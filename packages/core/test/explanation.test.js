import test from 'node:test';
import assert from 'node:assert/strict';
import { validateExplanation } from '../out/index.js';
const document = { nodes: [{id:'feature'}], relationships:[{id:'uses'}], evidence:[{id:'source'}] };
const explanation = () => ({protocolVersion:'1.0',title:'Explore',steps:[{id:'one',text:'A source-backed observation.',certainty:'confirmed',evidenceRefs:['source'],actions:[{type:'focus',nodeIds:['feature']}]}]});
test('accepts bounded visual explanation with known identities', () => assert.equal(validateExplanation(explanation(),document).valid,true));
test('rejects actions capable of execution and unknown fields', () => {
  const data=explanation(); data.steps[0].actions.push({type:'execute',command:'touch file'});
  assert.equal(validateExplanation(data,document).valid,false);
  const other=explanation(); other.steps[0].actions[0].script='alert(1)';
  assert.equal(validateExplanation(other,document).valid,false);
});
test('validates node, relationship and evidence references', () => {
  for(const action of [{type:'focus',nodeIds:['missing']},{type:'highlight-relationships',relationshipIds:['missing']},{type:'show-evidence',evidenceIds:['missing']},{type:'annotate',nodeId:'missing',text:'note'}]) {
    const data=explanation(); data.steps[0].actions=[action]; assert.equal(validateExplanation(data,document).valid,false);
  }
});
test('rejects unsupported versions, duplicate steps and ungrounded confirmed claims', () => {
  const data=explanation(); data.protocolVersion='2'; assert.equal(validateExplanation(data,document).valid,false);
  const duplicate=explanation(); duplicate.steps.push(duplicate.steps[0]); assert.equal(validateExplanation(duplicate,document).valid,false);
  const ungrounded=explanation(); ungrounded.steps[0].evidenceRefs=[]; assert.equal(validateExplanation(ungrounded,document).valid,false);
});
test('accepts explicitly uncertain explanations without evidence and rejects oversized input', () => {
 const data=explanation(); data.steps[0].certainty='unknown';data.steps[0].evidenceRefs=[];
 assert.equal(validateExplanation(data,document).valid,true);
 data.steps=Array(101).fill(data.steps[0]); assert.equal(validateExplanation(data,document).valid,false);
});
