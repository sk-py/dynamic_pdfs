import { useEffect, useRef, useState } from 'react';
import { editor } from 'monaco-editor/editor/editor.api';
import { jsonDefaults } from 'monaco-editor/languages/features/json/register';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
import 'monaco-editor/editor/contrib/find/browser/findController';
import 'monaco-editor/editor/contrib/folding/browser/folding';
import { IMAGE_LABEL_PLACEMENTS, matrixStyleOptions } from '@pdf-templates/schema';
import JsonWorker from 'monaco-editor/language/json/json.worker?worker';
import EditorWorker from 'monaco-editor/editor/editor.worker?worker';

self.MonacoEnvironment = {
  getWorker: (_, language) => language === 'json' ? new JsonWorker() : new EditorWorker(),
};

type Props = { value: string; onChange: (value: string) => void; readOnly: boolean };

const imageOptions = {
  imageLabel: { type: 'string', description: 'Caption printed in this image cell.' },
  imageLabelPlacement: { enum: IMAGE_LABEL_PLACEMENTS },
  imagePlacement: { enum: ['left', 'center', 'right'] },
  imageWidth: { type: 'number', description: 'Image width in pixels.' },
  imageHeight: { type: 'number', description: 'Image height in pixels.' },
};

const textStyle = { type:'object', properties:{
  ...Object.fromEntries(Object.entries(matrixStyleOptions).map(([key,values])=>[key,{enum:values}])),
  color:{type:'string',examples:['#222222']}, backgroundColor:{type:'string',examples:['#eeeeee']},
  fontSize:{type:'string',examples:['14px']},
} };

jsonDefaults.setDiagnosticsOptions({
  ...jsonDefaults.diagnosticsOptions,
  schemas: [{
    uri: 'inmemory://schemas/sample-payload.json', fileMatch: ['*'],
    schema: {
      additionalProperties: { $ref: '#/definitions/payloadValue' },
      definitions: {
        payloadValue: {
          additionalProperties: { $ref: '#/definitions/payloadValue' },
          items: { $ref: '#/definitions/payloadValue' },
          properties: {
            useDefaultHeaderStyle: { type: 'boolean', description: 'Override the template header styling for this render. The header row stays visible if enabled.' },
            rows: { type: 'array', items: {
              properties: imageOptions,
              additionalProperties: { properties: { value: {}, textStyle, ...imageOptions } },
            } },
            columns: { type: 'array', items: { properties: {
              key: { type: 'string' }, label: { type: 'string' },
              value: { type: 'string', description: 'Column heading when label is omitted.' },
              type: { examples: ['image'] }, textStyle, headerTextStyle: { ...textStyle, description: 'Style only this column heading.' }, ...imageOptions,
            } } },
          },
        },
      },
    },
  }],
  schemaValidation: 'ignore',
});

export default function SamplePayloadEditor({ value, onChange, readOnly }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<editor.IStandaloneCodeEditor | null>(null);
  const initial = useRef({ value, readOnly });
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const view = editor.create(host.current!, {
      ...initial.current, language: 'json', theme: 'vs', ariaLabel: 'Sample payload JSON',
      automaticLayout: true, minimap: { enabled: false }, tabSize: 2,
      scrollBeyondLastLine: false, wordWrap: 'on',
      quickSuggestions: { other: true, strings: true, comments: false },
      folding: true, showFoldingControls: 'always',
    });
    instance.current = view;
    const changes = view.onDidChangeModelContent(() => onChange(view.getValue()));
    return () => {
      changes.dispose();
      view.dispose();
      instance.current = null;
    };
  }, [onChange]);

  useEffect(() => {
    const view = instance.current;
    if (view && view.getValue() !== value) view.setValue(value);
  }, [value]);

  useEffect(() => { instance.current?.updateOptions({ readOnly }); }, [readOnly]);

  return <>
    <div className="payload-actions">
    {!readOnly && <button type="button" onClick={() => {
      const view = instance.current;
      view?.focus();
      view?.trigger('sample-data', 'editor.action.triggerSuggest', {});
    }}>Show suggestions</button>}
    <button type="button" aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Restore size' : 'Expand editor'}
    </button>
    </div>
    <div className="payload-resizer" data-expanded={expanded}>
      <div ref={host} style={{ height: '100%' }} />
    </div>
  </>;
}
