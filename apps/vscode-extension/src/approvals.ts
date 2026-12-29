// Holds the key that signs what a person approves in the map, and the keys of others whose approvals count here.
// Both live in VS Code's secret storage. Nothing about trust is ever read from the project, because agents can write there.
import * as vscode from "vscode";
import { approvalsIn, isSigned, sealOf, setApprovalCheck, type RevimDocument, type RevimSignature } from "@revim/core";
import { checkWith, keyId, newPrivateKey, publicKeyOf, publishTrusted, readSharedKey, shareKey, signApprovals, type TrustedKey } from "../../../packages/cli/src/signing";

const OWN = "revim.approvals.key", OTHERS = "revim.approvals.trusted";
const readable = (id: string) => id.replace(/(.{4})(?=.)/g, "$1 ");

export class Approvals implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  readonly ready: Promise<void>;
  private readonly watching: vscode.Disposable;
  private own: string | undefined;
  private others: TrustedKey[] = [];

  constructor(private readonly context: vscode.ExtensionContext) {
    this.ready = this.load();
    // Another window may have made the key, or trusted someone.
    this.watching = context.secrets.onDidChange(event => { if (event.key === OWN || event.key === OTHERS) void this.load(); });
  }
  dispose(): void { this.watching.dispose(); this.changed.dispose(); }

  private async load(): Promise<void> {
    try {
      const own = await this.context.secrets.get(OWN), others: unknown = JSON.parse(await this.context.secrets.get(OTHERS) ?? "[]");
      if (own) publicKeyOf(own); // A damaged key must not be used.
      this.own = own;
      this.others = Array.isArray(others) ? others.filter((item): item is TrustedKey => typeof item?.name === "string" && typeof item?.key === "string") : [];
    } catch { this.own = undefined; this.others = []; }
    this.use();
  }
  private use(): void {
    const mine = this.own && publicKeyOf(this.own), trusted = [...(mine ? [{ name: "You", key: mine }] : []), ...this.others];
    setApprovalCheck(checkWith(trusted));
    if (mine) try { publishTrusted(mine, trusted); } catch { /* Only the command line then shows approvals as not verified. */ }
    this.changed.fire();
  }

  private making: Promise<string> | undefined;
  private key(): Promise<string> {
    return this.own ? Promise.resolve(this.own) : this.making ??= (async () => {
      // An unreadable key is not replaced: that would quietly end the trust in everything it signed.
      const stored = await this.context.secrets.get(OWN);
      if (stored) publicKeyOf(stored); else await this.context.secrets.store(OWN, newPrivateKey());
      this.own = (await this.context.secrets.get(OWN))!;
      this.use();
      return this.own;
    })().finally(() => { this.making = undefined; });
  }

  /** Signs what the person just approved. `named` comes from the panel; other approvals in the document stay as they are. */
  async sign(document: RevimDocument, named: string[], remembered: Map<string, RevimSignature>): Promise<void> {
    await this.ready;
    let key: string | undefined, problem = "";
    if (named.length) try { key = await this.key(); } catch (error) { problem = error instanceof Error ? error.message : String(error); }
    if (signApprovals(document, named, key, remembered)) void vscode.window.showWarningMessage(`Your approval was saved but could not be signed, so it shows as not verified. VS Code could not use its secret storage: ${problem || "no key"}`);
  }
  /** What the panel may show as approved. It cannot check signatures itself. */
  seals(document: RevimDocument): string[] {
    return approvalsIn(document).flatMap(item => item.holder.signature && isSigned(item) ? [sealOf(item.statement, item.holder.signature)] : []);
  }

  /** Lets people who share a map count each other's approvals. */
  async manage(): Promise<void> {
    await this.ready;
    const picked = await vscode.window.showQuickPick([
      { label: "Copy my approval key", detail: "Send it to people who work on the same map. It lets them check your approvals, not make them.", run: async () => {
        await vscode.env.clipboard.writeText(shareKey(publicKeyOf(await this.key())));
        void vscode.window.showInformationMessage(`Copied. Its fingerprint is ${readable(keyId(publicKeyOf(await this.key())))}. Tell it to them in another way than the key, for example by phone.`);
      } },
      { label: "Trust someone's approval key", detail: "Their approvals then count on this computer, in every project.", run: () => this.trust() },
      ...this.others.map(item => ({ label: `Stop trusting ${item.name}`, detail: readable(keyId(item.key)), run: () => this.store(this.others.filter(other => other.key !== item.key)) }))
    ], { title: "Whose approvals count on this computer" });
    await picked?.run();
  }
  private async store(others: TrustedKey[]): Promise<void> { await this.context.secrets.store(OTHERS, JSON.stringify(others)); this.others = others; this.use(); }
  private async trust(): Promise<void> {
    const text = await vscode.window.showInputBox({ title: "Their approval key", placeHolder: "revim-key:…", ignoreFocusOut: true, validateInput: value => !value || readSharedKey(value) ? undefined : "This is not a Revim approval key" });
    const key = text && readSharedKey(text);
    if (!key) return;
    const name = (await vscode.window.showInputBox({ title: "Whose key is it?", ignoreFocusOut: true }))?.trim().slice(0, 80);
    if (!name) return;
    const yes = "Trust This Key";
    if (await vscode.window.showWarningMessage(`Trust approvals signed by ${name}?`, { modal: true, detail: `Fingerprint: ${readable(keyId(key))}\n\nAsk ${name} to read theirs to you. A key that you found in a project or got from a coding agent may be the agent's own.` }, yes) !== yes) return;
    await this.key(); // The list for the command line is kept under this computer's own key.
    await this.store([...this.others.filter(item => item.key !== key), { name, key }]);
  }
}
