import type { Editor, Range } from '@tiptap/core';
import type { TemplateSummary } from './editor-api';
import type { SlashItem } from './extensions/slash';
import { focusTextblockFrom } from './operations';

/*
 * «/» ro'yxati. Tartib — ko'p ishlatiladigani tepada. Qidiruv nom boshidan, keyin kalit so'zlardan
 * (lotin, kirill, inglizcha): «/jad» → Jadval, «/табл» → Jadval, «/h2» → Sarlavha 2.
 */

export interface SlashActions {
  pickImages(at: number): void;
  openVideo(): void;
  openButton(): void;
  openTemplates(): void;
  insertTemplate(id: number, at: number): void;
}

const run = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range);

/** Blok qo'shib, kursorni uning ichiga qo'yish */
function insertAndFocus(editor: Editor, range: Range, node: Record<string, unknown>) {
  run(editor, range).insertContent(node).run();
  focusTextblockFrom(editor, range.from - 1);
}

export function buildSlashItems(templates: TemplateSummary[] | null, actions: SlashActions): SlashItem[] {
  const items: SlashItem[] = [
    {
      id: 'h2',
      title: 'Sarlavha 2',
      hint: 'Katta boʻlim nomi',
      keywords: ['h2', 'heading', 'заголовок', 'sarlavha'],
      icon: 'H2',
      run: (editor, range) => run(editor, range).setNode('heading', { level: 2 }).run(),
    },
    {
      id: 'h3',
      title: 'Sarlavha 3',
      hint: 'Kichik boʻlim nomi',
      keywords: ['h3', 'heading', 'заголовок', 'sarlavha'],
      icon: 'H3',
      run: (editor, range) => run(editor, range).setNode('heading', { level: 3 }).run(),
    },
    {
      id: 'h4',
      title: 'Sarlavha 4',
      hint: 'Eng kichik sarlavha',
      keywords: ['h4', 'heading', 'заголовок', 'sarlavha'],
      icon: 'H4',
      run: (editor, range) => run(editor, range).setNode('heading', { level: 4 }).run(),
    },
    {
      id: 'paragraph',
      title: 'Oddiy matn',
      hint: 'Xatboshi',
      keywords: ['matn', 'text', 'paragraph', 'текст', 'p'],
      icon: 'paragraph',
      run: (editor, range) => run(editor, range).setParagraph().run(),
    },
    {
      id: 'table',
      title: 'Jadval',
      hint: 'Qator va ustunlar, oʻlchamlar uchun',
      keywords: ['table', 'таблица', 'jadval', 'oʻlcham'],
      icon: 'table',
      run: (editor, range) => run(editor, range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      id: 'image',
      title: 'Rasm yoki galereya',
      hint: 'Sudrab tashlang yoki nusxalab qoʻying',
      keywords: ['image', 'rasm', 'galereya', 'gallery', 'photo', 'foto', 'фото', 'картинка', 'изображение'],
      icon: 'image',
      run: (editor, range) => {
        run(editor, range).run();
        actions.pickImages(editor.state.selection.from);
      },
    },
    {
      id: 'video',
      title: 'Video',
      hint: 'YouTube, Instagram Reels yoki fayl',
      keywords: ['youtube', 'reels', 'instagram', 'видео', 'video'],
      icon: 'video',
      run: (editor, range) => {
        run(editor, range).run();
        actions.openVideo();
      },
    },
    {
      id: 'button',
      title: 'Tugma',
      hint: 'Telegram, qoʻngʻiroq yoki havola',
      keywords: ['button', 'telegram', 'whatsapp', 'qoʻngʻiroq', 'кнопка', 'tugma'],
      icon: 'button',
      run: (editor, range) => {
        run(editor, range).run();
        actions.openButton();
      },
    },
    {
      id: 'bulletList',
      title: 'Belgili roʻyxat',
      hint: '• bandlar',
      keywords: ['list', 'ul', 'royxat', 'список', 'marker'],
      icon: 'bulletList',
      run: (editor, range) => run(editor, range).toggleBulletList().run(),
    },
    {
      id: 'orderedList',
      title: 'Raqamli roʻyxat',
      hint: '1. 2. 3. bandlar',
      keywords: ['ol', 'list', 'royxat', 'нумерованный', 'список', 'raqam'],
      icon: 'orderedList',
      run: (editor, range) => run(editor, range).toggleOrderedList().run(),
    },
    {
      id: 'callout',
      title: 'Eslatma bloki',
      hint: 'Rangli quti: muhim maʼlumot uchun',
      keywords: ['callout', 'eslatma', 'info', 'ogohlantirish', 'заметка', 'внимание', 'note'],
      icon: 'callout',
      run: (editor, range) => run(editor, range).wrapIn('callout', { variant: 'info' }).run(),
    },
    {
      id: 'faq',
      title: 'Savol-javob',
      hint: 'Bosilganda ochiladigan javob',
      keywords: ['faq', 'savol', 'javob', 'accordion', 'details', 'вопрос', 'ответ'],
      icon: 'details',
      run: (editor, range) =>
        insertAndFocus(editor, range, {
          type: 'details',
          content: [{ type: 'detailsSummary' }, { type: 'detailsContent', content: [{ type: 'paragraph' }] }],
        }),
    },
    {
      id: 'quote',
      title: 'Iqtibos',
      hint: 'Mijoz fikri yoki koʻchirma',
      keywords: ['quote', 'blockquote', 'iqtibos', 'цитата'],
      icon: 'quote',
      run: (editor, range) => run(editor, range).toggleBlockquote().run(),
    },
    {
      id: 'rule',
      title: 'Ajratuvchi chiziq',
      hint: 'Boʻlimlar orasiga',
      keywords: ['hr', 'divider', 'line', 'chiziq', 'линия', 'разделитель'],
      icon: 'rule',
      run: (editor, range) => run(editor, range).setHorizontalRule().run(),
    },
  ];

  if (templates?.length) {
    for (const template of templates) {
      items.push({
        id: `template-${template.id}`,
        title: `Shablon: ${template.name}`,
        hint: template.isShared ? 'Saqlangan umumiy blok' : 'Saqlangan shablon',
        keywords: ['shablon', 'template', 'шаблон', template.name],
        icon: 'templates',
        run: (editor, range) => {
          run(editor, range).run();
          actions.insertTemplate(template.id, editor.state.selection.from);
        },
      });
    }
  } else {
    items.push({
      id: 'templates',
      title: 'Shablonlar',
      hint: 'Saqlangan matnlar va umumiy bloklar',
      keywords: ['shablon', 'template', 'шаблон'],
      icon: 'templates',
      run: (editor, range) => {
        run(editor, range).run();
        actions.openTemplates();
      },
    });
  }
  return items;
}
