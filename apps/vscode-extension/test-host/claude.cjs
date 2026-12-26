// Speaks just enough of Claude Code's messages for the test in a real VS Code window.
const fs = require('node:fs');
const send = value => process.stdout.write(`${JSON.stringify(value)}\n`);
const content = part => send({ type: 'assistant', parent_tool_use_id: null, message: { content: [part] } });
let rest = '', edit;
process.stdin.on('end', () => process.exit(0));
process.stdin.on('data', part => {
  rest += part;
  const lines = rest.split('\n'); rest = lines.pop();
  for (const line of lines) {
    const message = JSON.parse(line);
    if (message.type === 'control_request') { send({ type: 'control_response', response: { subtype: 'success', request_id: message.request_id, response: { models: [{ value: 'default', displayName: 'Default', supportsAutoMode: true }] } } }); continue; }
    if (message.type === 'user') {
      send({ type: 'system', subtype: 'init', session_id: 'host-session' });
      const again = process.argv.includes('--resume');
      if (/wait/.test(message.message.content)) { content({ type: 'text', text: again ? 'Still here.' : 'A fresh start.' }); continue; }
      edit = { file_path: `${process.cwd()}/src/main.ts`, old_string: 'main = 1', new_string: 'main = 2' };
      content({ type: 'tool_use', name: 'Read', input: { file_path: edit.file_path } });
      send({ type: 'control_request', request_id: 'edit-1', request: { subtype: 'can_use_tool', tool_name: 'Edit', input: edit } });
      continue;
    }
    if (message.response?.request_id !== 'edit-1') continue;
    const yes = message.response.response.behavior === 'allow';
    if (yes) { content({ type: 'tool_use', name: 'Edit', input: edit }); fs.writeFileSync(edit.file_path, fs.readFileSync(edit.file_path, 'utf8').replace(edit.old_string, edit.new_string)); }
    const text = yes ? 'I changed main to 2.' : 'I left it alone.';
    content({ type: 'text', text });
    send({ type: 'result', subtype: 'success', is_error: false, result: text });
  }
});
