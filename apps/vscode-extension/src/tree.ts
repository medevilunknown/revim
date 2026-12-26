// Architecture outline for the Activity Bar: a text alternative to the canvas.
import * as vscode from "vscode";
import { GraphIndex, type RevimDocument, type RevimNode } from "@revim/core";
import { parseRevim } from "@revim/format";

export interface OutlineItem { uri: vscode.Uri; node?: RevimNode; index: GraphIndex; label: string }

export class ArchitectureOutline implements vscode.TreeDataProvider<OutlineItem> {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  refresh(): void { this.changed.fire(); }

  getTreeItem({ uri, node, index, label }: OutlineItem): vscode.TreeItem {
    const children = index.children(node?.id ?? null).length;
    const item = new vscode.TreeItem(node?.presentation?.title ?? label, children
      ? node ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded
      : vscode.TreeItemCollapsibleState.None);
    item.id = `${uri.toString()}#${node?.id ?? ""}`;
    item.description = node ? (children ? String(children) : undefined) : vscode.workspace.asRelativePath(uri);
    item.tooltip = node?.presentation?.summary ?? node?.summary ?? "Open the diagram";
    item.command = { command: "revim.reveal", title: "Show in diagram", arguments: [uri, node?.id] };
    return item;
  }

  async getChildren(parent?: OutlineItem): Promise<OutlineItem[]> {
    if (parent) {
      return parent.index.children(parent.node?.id ?? null)
        .map(node => ({ uri: parent.uri, index: parent.index, node, label: node.title }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }
    const files = await vscode.workspace.findFiles("**/*.revim", "**/{node_modules,.git,dist,build,out,vendor}/**", 50);
    const items: OutlineItem[] = [];
    for (const uri of files.sort((a, b) => a.path.localeCompare(b.path))) {
      try {
        const open = vscode.workspace.textDocuments.find(document => document.uri.toString() === uri.toString());
        const text = open ? open.getText() : new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
        const document: RevimDocument = parseRevim(text);
        items.push({ uri, index: new GraphIndex(document), label: document.project.name });
      } catch {
        // An unreadable document still opens in the editor, which explains the problem.
      }
    }
    return items;
  }
}
