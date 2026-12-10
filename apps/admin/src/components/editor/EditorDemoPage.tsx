import { Button, Segmented } from 'antd';
import { useState } from 'react';
import { NetworkError } from '@/api/client';
import { PageHeader } from '@/components/PageHeader';
import { countCharacters, formatCount, type EditorContent, type EditorDoc, type EditorNode } from './doc';
import { RichEditor } from './RichEditor';
import { RichEditorTabs } from './RichEditorTabs';
import type { EditorVariant } from './types';
import { useEditorAutosave } from './useEditorAutosave';

/*
 * Sinov sahifasi (menyuda yo'q — /ui-kit/editor): muharrirni mahsulot, yetkazish va sahifa ko'rinishida sinash,
 * 100 000 belgili matn tezligi, «saqlab qayta ochish». Saqlash soxta: hech narsa serverga yozilmaydi.
 */

type DemoValue = { uz: EditorContent | null; ru: EditorContent | null };

const VARIANTS: Array<{ value: EditorVariant; label: string }> = [
  { value: 'product', label: 'Mahsulot tavsifi' },
  { value: 'delivery', label: 'Toʻlov va yetkazish' },
  { value: 'page', label: 'Sahifa' },
];

const SENTENCE =
  'Zich paxtadan tikilgan futbolka har kuni kiyishga qulay, yuvilganda kirishmaydi va rangini yo‘qotmaydi. ';

/** ~100 000 belgili hujjat: sarlavhalar, paragraflar, ro'yxatlar va jadval */
function largeDoc(chars = 100_000): EditorDoc {
  const content: EditorNode[] = [];
  let total = 0;
  for (let index = 0; total < chars; index += 1) {
    if (index % 20 === 0) {
      const text = `${index / 20 + 1}-boʻlim`;
      content.push({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text }] });
      total += text.length;
    }
    if (index % 25 === 7) {
      content.push({
        type: 'bulletList',
        content: ['Paxta 100%', '180 g/m²', '30° da yuving'].map((text) => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
        })),
      });
      total += 30;
    }
    const text = SENTENCE.repeat(2).trim();
    content.push({
      type: 'paragraph',
      content: [
        { type: 'text', text: text.slice(0, 40), marks: [{ type: 'bold' }] },
        { type: 'text', text: text.slice(40) },
      ],
    });
    total += text.length;
  }
  return { type: 'doc', content };
}

async function fakeSave(_value: DemoValue, signal: AbortSignal): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, 400);
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer);
      reject(new DOMException('Bekor qilindi', 'AbortError'));
    });
  });
  if (!navigator.onLine) throw new NetworkError();
  return new Date().toISOString();
}

export default function EditorDemoPage() {
  const [variant, setVariant] = useState<EditorVariant>('product');
  const [value, setValue] = useState<DemoValue>({ uz: null, ru: null });
  const [saved, setSaved] = useState<DemoValue>({ uz: null, ru: null });
  const [mount, setMount] = useState(0);
  const [timing, setTiming] = useState<string | null>(null);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const autosave = useEditorAutosave<DemoValue>({
    storageKey: `nafis:ui-kit:editor:${variant}`,
    value,
    dirty,
    save: async (next, signal) => {
      const at = await fakeSave(next, signal);
      setSaved(next);
      return at;
    },
  });

  const loadLarge = () => {
    const doc = largeDoc();
    const started = performance.now();
    setValue({ uz: doc, ru: null });
    // Muharrir matnni qo'yib, brauzer chizib bo'lgach
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        setTiming(`${formatCount(countCharacters(doc))} belgi — ${Math.round(performance.now() - started)} ms`);
      }),
    );
  };

  const reopen = () => {
    setValue(saved);
    setMount((current) => current + 1);
  };

  const json = JSON.stringify(variant === 'product' ? value : value.uz, null, 2);

  return (
    <>
      <PageHeader
        title="Matn muharriri"
        description="Sinov sahifasi: saqlash soxta, serverga hech narsa yozilmaydi"
        actions={
          <Segmented
            value={variant}
            onChange={(next) => {
              setVariant(next as EditorVariant);
              setMount((current) => current + 1);
            }}
            options={VARIANTS}
          />
        }
      />
      <section className="adm-card">
        <div className="adm-re-demo__actions">
          <Button onClick={loadLarge}>100 000 belgi</Button>
          <Button onClick={reopen}>Saqlanganini qayta ochish</Button>
          <Button
            onClick={() => {
              setValue({ uz: null, ru: null });
              setTiming(null);
            }}
          >
            Tozalash
          </Button>
          {timing && <span className="adm-muted">{timing}</span>}
        </div>
        {variant === 'product' ? (
          <RichEditorTabs
            key={mount}
            label="Toʻliq tavsif"
            title="Toʻliq tavsif"
            variant="product"
            sharedBlocks
            rows={10}
            value={value}
            onChange={setValue}
            status={autosave.status}
          />
        ) : (
          <RichEditor
            key={mount}
            label={variant === 'delivery' ? 'Toʻlov va yetkazish' : 'Sahifa matni'}
            title={variant === 'delivery' ? 'Toʻlov va yetkazish' : 'Sahifa matni'}
            lang="uz"
            variant={variant}
            rows={10}
            value={value.uz}
            onChange={(doc) => setValue({ uz: doc, ru: null })}
            status={autosave.status}
          />
        )}
      </section>
      <section className="adm-card">
        <details>
          <summary>Saqlanadigan hujjat (JSON, {formatCount(json.length)} belgi)</summary>
          <pre className="adm-re-demo__json">{json.length > 20_000 ? `${json.slice(0, 20_000)}\n…` : json}</pre>
        </details>
      </section>
    </>
  );
}
