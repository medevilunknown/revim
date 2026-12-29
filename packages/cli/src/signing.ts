// Signs approvals and checks the signatures. Used by VS Code, which holds the key, and by the command line, which only checks.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify, randomUUID, type KeyObject } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { approvalsIn, isSigned, setApprovalCheck, type ApprovalCheck, type RevimDocument, type RevimSignature } from "@revim/core";

/** A public key whose approvals count on this computer. */
export interface TrustedKey { name: string; key: string }

const publicObject = (key: string): KeyObject => {
  const object = createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
  if (object.asymmetricKeyType !== "ed25519") throw new Error("Not a Revim approval key");
  return object;
};
export const keyId = (key: string): string => createHash("sha256").update(Buffer.from(key, "base64")).digest("hex").slice(0, 32);
export const newPrivateKey = (): string => generateKeyPairSync("ed25519").privateKey.export({ format: "der", type: "pkcs8" }).toString("base64");
const privateObject = (key: string) => createPrivateKey({ key: Buffer.from(key, "base64"), format: "der", type: "pkcs8" });
export const publicKeyOf = (key: string): string => createPublicKey(privateObject(key)).export({ format: "der", type: "spki" }).toString("base64");

const SHARED = "revim-key:";
export const shareKey = (key: string): string => `${SHARED}${key}`;
/** The public key in a text that someone sent, in the one form Revim itself would write. */
export function readSharedKey(text: string): string | undefined {
  const key = text.trim().startsWith(SHARED) ? text.trim().slice(SHARED.length) : "";
  try { return key.length <= 200 && publicObject(key).export({ format: "der", type: "spki" }).toString("base64") === key ? key : undefined; } catch { return undefined; }
}

const signed = (key: string, at: string, statement: string): Buffer => Buffer.from(`revim-approval-1\n${key}\n${at}\n${statement}`);
export function makeSignature(privateKey: string, statement: string, at = new Date().toISOString()): RevimSignature {
  const key = keyId(publicKeyOf(privateKey));
  return { key, at, value: sign(null, signed(key, at, statement), privateObject(privateKey)).toString("base64") };
}

const MAX_REMEMBERED = 5000;
export function checkWith(trusted: TrustedKey[]): ApprovalCheck {
  const keys = new Map<string, KeyObject>();
  for (const { key } of trusted) try { keys.set(keyId(key), publicObject(key)); } catch { /* A damaged key trusts nobody. */ }
  const known = new Map<string, boolean>();
  return (statement, { key, at, value }) => {
    const object = keys.get(key);
    if (!object) return false;
    const name = `${key}\n${at}\n${value}\n${statement}`;
    let good = known.get(name);
    if (good === undefined) {
      try { good = verify(null, signed(key, at, statement), object, Buffer.from(value, "base64")); } catch { good = false; }
      if (known.size >= MAX_REMEMBERED) known.clear();
      known.set(name, good);
    }
    return good;
  };
}

/**
 * Signs the named approvals, and nothing else. `remembered` holds signatures seen earlier: the editor may send a document
 * that it made before it learned of a signature, and the same words need no second approval.
 */
export function signApprovals(document: RevimDocument, named: Iterable<string>, privateKey: string | undefined, remembered = new Map<string, RevimSignature>()): number {
  const wanted = new Set(named);
  let missing = 0;
  for (const approval of approvalsIn(document)) {
    if (!isSigned(approval)) {
      const earlier = remembered.get(approval.statement);
      if (earlier && isSigned({ ...approval, holder: { signature: earlier } })) approval.holder.signature = earlier;
      else if (wanted.has(approval.subject)) { if (privateKey) approval.holder.signature = makeSignature(privateKey, approval.statement); else missing += 1; }
    }
    if (approval.holder.signature && isSigned(approval)) remembered.set(approval.statement, approval.holder.signature);
  }
  return missing;
}

// ---- The list for the command line ---------------------------------------------------------------
// VS Code trusts only what is in its own secret storage. The command line cannot read that, so it gets the public keys in the
// home folder. A program with the user's rights could add a key there; that would mislead the command line, not VS Code.
/** Revim's own folder, outside every project. */
export const homeFolder = (): string => process.env.REVIM_HOME || path.join(os.homedir(), ".revim");
const listFolder = (): string => path.join(homeFolder(), "trusted-keys");
const isKey = (value: unknown): value is TrustedKey => typeof value === "object" && value !== null && typeof (value as TrustedKey).name === "string" && typeof (value as TrustedKey).key === "string";

/** Each editor writes its own file, named after its own key, so that two editors do not undo each other. */
export function publishTrusted(own: string, trusted: TrustedKey[]): void {
  const folder = listFolder(), file = path.join(folder, `${keyId(own)}.json`), text = `${JSON.stringify(trusted, null, 2)}\n`;
  try { if (fs.readFileSync(file, "utf8") === text) return; } catch { /* Written below. */ }
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try { fs.writeFileSync(temporary, text, { flag: "wx", mode: 0o600 }); fs.renameSync(temporary, file); } finally { fs.rmSync(temporary, { force: true }); }
}
export function publishedKeys(): TrustedKey[] {
  let names: string[] = [];
  try { names = fs.readdirSync(listFolder()).filter(name => name.endsWith(".json")); } catch { return []; }
  return names.flatMap(name => { try { const list: unknown = JSON.parse(fs.readFileSync(path.join(listFolder(), name), "utf8")); return Array.isArray(list) ? list.filter(isKey) : []; } catch { return []; } });
}
let current = "";
/** Read again each time, because VS Code may add a key while an agent is connected. */
export function trustPublishedKeys(): void {
  const keys = publishedKeys(), text = JSON.stringify(keys);
  if (text === current) return;
  current = text;
  setApprovalCheck(checkWith(keys));
}
