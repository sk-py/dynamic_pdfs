import { useEffect, useRef } from 'react';
import { editor } from 'monaco-editor/editor/editor.api';
import { jsonDefaults } from 'monaco-editor/languages/features/json/register';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController';
import 'monaco-editor/editor/contrib/find/browser/findController';
import 'monaco-editor/editor/contrib/folding/browser/folding';
import { IMAGE_LABEL_PLACEMENTS } from '@pdf-templates/schema';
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

jsonDefaults.setDiagnosticsOptions({
  ...jsonDefaults.diagnosticsOptions,
  schemas: [{
    uri: 'inmemory://schemas/sample-payload.json', fileMatch: ['*'],
    schema: { additionalProperties: { properties: {
      rows: { items: { properties: imageOptions } },
      columns: { items: { properties: {
        key: { type: 'string' }, label: { type: 'string' }, value:{type:'string',description:'Column heading when label is omitted.'}, type: { examples: ['image'] }, ...imageOptions,
      } } },
    } } },
  }],
  schemaValidation: 'ignore',
});

export default function SamplePayloadEditor({ value, onChange, readOnly }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const instance = useRef<editor.IStandaloneCodeEditor | null>(null);
  const initial = useRef({ value, readOnly });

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

  return <div ref={host} style={{ height: 320, minWidth: 0, marginTop: 12 }} />;
}
