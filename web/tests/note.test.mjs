import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './load.mjs';

const { addTask, cleanNote, continueTask, parseNote, toggleTask } = await load('lib/note.ts');

test('anotação antiga, só com texto, continua igual', () => {
  const note = 'Pagar IPVA dia 10\n\nFalar com o contador [urgente]';
  assert.ok(parseNote(note).every(line => line.done === undefined));
  assert.equal(parseNote(note).map(line => line.text).join('\n'), note);
  assert.equal(cleanNote(note), note);
});

test('marcar uma tarefa muda só a linha dela', () => {
  const note = 'Dezembro\n[ ] IPVA\n[x] IPTU\n[ ] IPVA';
  assert.deepEqual(parseNote(note).map(l => l.done), [undefined, false, true, false]);
  assert.equal(toggleTask(note, 3), 'Dezembro\n[ ] IPVA\n[x] IPTU\n[x] IPVA');
  assert.equal(toggleTask(note, 2), 'Dezembro\n[ ] IPVA\n[ ] IPTU\n[ ] IPVA');
  assert.equal(toggleTask(note, 0), note);
});

test('tarefas vazias não são salvas, linhas em branco sim', () => {
  assert.equal(cleanNote('[ ] IPVA\n[ ] \n\nTexto\n[ ]'), '[ ] IPVA\n\nTexto');
  assert.equal(cleanNote('[ ] '), '');
});

test('botão de tarefa: vira tarefa, começa outra ou aproveita a vazia', () => {
  assert.deepEqual(addTask('', 0), { text: '[ ] ', cursor: 4 });
  assert.deepEqual(addTask('IPVA', 2), { text: '[ ] IPVA', cursor: 8 });
  assert.deepEqual(addTask('[ ] IPVA\nfim', 5), { text: '[ ] IPVA\n[ ] \nfim', cursor: 13 });
  assert.deepEqual(addTask('[ ] ', 4), { text: '[ ] ', cursor: 4 });
});

test('Enter continua a lista e, na tarefa vazia, encerra', () => {
  assert.deepEqual(continueTask('[x] IPVA', 8), { text: '[x] IPVA\n[ ] ', cursor: 13 });
  assert.deepEqual(continueTask('[ ] IPVA\n[ ] ', 13), { text: '[ ] IPVA\n', cursor: 9 });
  assert.equal(continueTask('IPVA', 4), null);
});
