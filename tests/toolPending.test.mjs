import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newAnthropicState, reduceAnthropic } from '../src/main/providers/anthropicParse.ts'
import { newResponsesState, reduceResponses } from '../src/main/providers/responsesParse.ts'

const noop = () => {}

test('Anthropic: بداية كتلة tool_use تُبلغ الاسم والمعرّف قبل اكتمال المعطيات', () => {
  const st = newAnthropicState()
  const started = []
  const onStart = (id, name) => started.push({ id, name })
  reduceAnthropic(st, { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'write_file' } }, noop, noop, onStart)
  reduceAnthropic(st, { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"path":"a.html","content":"x' } }, noop, noop, onStart)
  assert.deepEqual(started, [{ id: 'toolu_1', name: 'write_file' }])
})

test('Responses: function_call المضاف يُبلغ الاسم والمعرّف مرة واحدة', () => {
  const st = newResponsesState()
  const started = []
  const onStart = (id, name) => started.push({ id, name })
  reduceResponses(st, { type: 'response.output_item.added', output_index: 0, item: { type: 'function_call', call_id: 'call_9', name: 'edit_file', arguments: '' } }, noop, noop, onStart)
  reduceResponses(st, { type: 'response.function_call_arguments.delta', output_index: 0, delta: '{"path"' }, noop, noop, onStart)
  assert.deepEqual(started, [{ id: 'call_9', name: 'edit_file' }])
})
