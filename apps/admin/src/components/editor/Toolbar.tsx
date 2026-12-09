import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { Dropdown, Popover } from 'antd';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { DialogState } from './context';
import {
  AlignCenterIcon,
  AlignLeftIcon,
  AlignRightIcon,
  BulletListIcon,
  ButtonIcon,
  CalloutIcon,
  ChevronIcon,
  DetailsIcon,
  ImageIcon,
  LinkIcon,
  MarkerIcon,
  OrderedListIcon,
  QuoteIcon,
  RedoIcon,
  RuleIcon,
  TableIcon,
  TemplatesIcon,
  UndoIcon,
  UnlinkIcon,
  VideoIcon,
} from './icons';
import { menuPlacement, type MenuPlacement } from './placement';

/*
 * Asboblar paneli (maket AdminProduct): matn turi, belgilar, rang, tekislash, bloklar, qo'shish, shablonlar,
 * bekor qilish/qaytarish. Jadval yoki havola ichida — ikkinchi qator (jadval amallari / havola).
 * Tugmalar bosilganda muharrir fokusni yo'qotmaydi (`mousedown` — preventDefault): telefonda klaviatura yopilmaydi.
 */

export const TEXT_COLORS: Array<{ value: string; label: string }> = [
  { value: '#1f3a2e', label: 'Toʻq yashil' },
  { value: '#1a6942', label: 'Yashil' },
  { value: '#c73e15', label: 'Qizil' },
  { value: '#d9822b', label: 'Toʻq sariq' },
  { value: '#2457c5', label: 'Koʻk' },
  { value: '#7a3fb5', label: 'Binafsha' },
  { value: '#5b6070', label: 'Kulrang' },
];

export const HIGHLIGHT_COLORS: Array<{ value: string; label: string }> = [
  { value: '#fff1b8', label: 'Sariq' },
  { value: '#e6f2eb', label: 'Yashil' },
  { value: '#fde3d8', label: 'Pushti' },
  { value: '#e3edfb', label: 'Koʻk' },
  { value: '#efeae1', label: 'Kulrang' },
];

/** «Matn turi» menyusi balandligi (4 band, sensorli ekranda 44 px) */
const BLOCK_MENU_HEIGHT = 200;

const BLOCK_TYPES = [
  { key: 'p', label: 'Oddiy matn' },
  { key: 'h2', label: 'Sarlavha 2' },
  { key: 'h3', label: 'Sarlavha 3' },
  { key: 'h4', label: 'Sarlavha 4' },
] as const;

type BlockKey = (typeof BLOCK_TYPES)[number]['key'];

function selectState({ editor }: { editor: Editor | null }) {
  if (!editor) return null;
  const level = ([2, 3, 4] as const).find((value) => editor.isActive('heading', { level: value }));
  const inTable = editor.isActive('table');
  return {
    block: (level ? `h${level}` : 'p') as BlockKey,
    bold: editor.isActive('bold'),
    italic: editor.isActive('italic'),
    underline: editor.isActive('underline'),
    strike: editor.isActive('strike'),
    color: (editor.getAttributes('textStyle').color as string | undefined) ?? null,
    highlight: editor.isActive('highlight')
      ? ((editor.getAttributes('highlight').color as string | null | undefined) ?? '#fff1b8')
      : null,
    align: editor.isActive({ textAlign: 'center' })
      ? 'center'
      : editor.isActive({ textAlign: 'right' })
        ? 'right'
        : 'left',
    bulletList: editor.isActive('bulletList'),
    orderedList: editor.isActive('orderedList'),
    blockquote: editor.isActive('blockquote'),
    callout: editor.isActive('callout'),
    details: editor.isActive('details'),
    link: editor.isActive('link'),
    linkHref: (editor.getAttributes('link').href as string | undefined) ?? null,
    inTable,
    canMerge: inTable && editor.can().mergeCells(),
    canSplit: inTable && editor.can().splitCell(),
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
    inSummary: editor.isActive('detailsSummary'),
  };
}

interface ToolButtonProps {
  label: string;
  shortcut?: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick(): void;
  children: ReactNode;
  className?: string;
}

function ToolButton({ label, shortcut, pressed, disabled, onClick, children, className }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`adm-re-tool${pressed ? ' is-active' : ''}${className ? ` ${className}` : ''}`}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={pressed === undefined ? undefined : pressed}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const Sep = () => <span className="adm-re-toolbar__sep" aria-hidden="true" />;

function Swatches({
  colors,
  current,
  onPick,
  resetLabel,
  kind,
}: {
  colors: Array<{ value: string; label: string }>;
  current: string | null;
  onPick(value: string | null): void;
  resetLabel: string;
  kind: 'text' | 'background';
}) {
  return (
    <div className="adm-re-swatches" role="group" aria-label={kind === 'text' ? 'Matn rangi' : 'Fon rangi'}>
      <button
        type="button"
        className={`adm-re-swatches__reset${current === null ? ' is-active' : ''}`}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onPick(null)}
      >
        {resetLabel}
      </button>
      <div className="adm-re-swatches__grid">
        {colors.map((color) => (
          <button
            key={color.value}
            type="button"
            className={`adm-re-swatches__item${current === color.value ? ' is-active' : ''}`}
            aria-label={color.label}
            aria-pressed={current === color.value}
            title={color.label}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onPick(color.value)}
          >
            <span
              style={kind === 'text' ? { color: color.value } : { background: color.value }}
              className={kind === 'text' ? 'adm-re-swatches__text' : 'adm-re-swatches__bg'}
            >
              {kind === 'text' ? 'A' : ''}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface ToolbarProps {
  editor: Editor;
  openDialog(dialog: DialogState): void;
  pickImages(): void;
  /** Shablonlar tugmasi (shablon oynasidagi muharrirda — yo'q) */
  onTemplates?(): void;
  /** Telefonda klaviatura ochiq: panel klaviatura ustida */
  floatingStyle?: CSSProperties;
  /** Panel oxirida (masalan, ko'rinish almashtirgich) */
  end?: ReactNode;
}

export function Toolbar({ editor, openDialog, pickImages, onTemplates, floatingStyle, end }: ToolbarProps) {
  const state = useEditorState({ editor, selector: selectState });
  const [colorOpen, setColorOpen] = useState<'text' | 'background' | null>(null);
  // «Matn turi» menyusi: ochiq bo'lsa — qayerga (telefonda klaviatura ustidagi panelda — tepaga)
  const [blockMenu, setBlockMenu] = useState<MenuPlacement | null>(null);
  const blockButton = useRef<HTMLButtonElement>(null);
  if (!state) return null;
  const chain = () => editor.chain().focus();
  const blockLabel = BLOCK_TYPES.find((item) => item.key === state.block)?.label ?? 'Oddiy matn';
  const noBlocks = state.inSummary;

  const setBlock = (key: BlockKey) => {
    if (key === 'p') chain().setParagraph().run();
    else
      chain()
        .setNode('heading', { level: Number(key.slice(1)) })
        .run();
  };

  return (
    <div className={`adm-re-toolbar-wrap${floatingStyle ? ' is-floating' : ''}`} style={floatingStyle}>
      <div className="adm-re-toolbar" role="toolbar" aria-label="Matn muharriri asboblari">
        <Dropdown
          trigger={['click']}
          disabled={noBlocks}
          open={blockMenu !== null}
          placement={blockMenu ?? 'bottomLeft'}
          onOpenChange={(open) => setBlockMenu(open ? menuPlacement(blockButton.current, BLOCK_MENU_HEIGHT) : null)}
          menu={{
            selectedKeys: [state.block],
            items: BLOCK_TYPES.map((item) => ({ key: item.key, label: item.label })),
            onClick: ({ key }) => {
              setBlockMenu(null);
              setBlock(key as BlockKey);
            },
          }}
        >
          <button
            ref={blockButton}
            type="button"
            className="adm-re-tool adm-re-tool--select"
            aria-label={`Matn turi: ${blockLabel}`}
            onMouseDown={(event) => event.preventDefault()}
          >
            <span>{blockLabel}</span>
            <ChevronIcon size={14} />
          </button>
        </Dropdown>
        <Sep />
        <ToolButton
          label="Qalin"
          shortcut="Ctrl+B"
          pressed={state.bold}
          onClick={() => chain().toggleBold().run()}
          className="adm-re-tool--b"
        >
          B
        </ToolButton>
        <ToolButton
          label="Kursiv"
          shortcut="Ctrl+I"
          pressed={state.italic}
          onClick={() => chain().toggleItalic().run()}
          className="adm-re-tool--i"
        >
          I
        </ToolButton>
        <ToolButton
          label="Tagiga chizilgan"
          shortcut="Ctrl+U"
          pressed={state.underline}
          onClick={() => chain().toggleUnderline().run()}
          className="adm-re-tool--u"
        >
          U
        </ToolButton>
        <ToolButton
          label="Ustidan chizilgan"
          shortcut="Ctrl+Shift+S"
          pressed={state.strike}
          onClick={() => chain().toggleStrike().run()}
          className="adm-re-tool--s"
        >
          S
        </ToolButton>
        <Popover
          trigger="click"
          open={colorOpen === 'text'}
          onOpenChange={(open) => setColorOpen(open ? 'text' : null)}
          content={
            <Swatches
              kind="text"
              colors={TEXT_COLORS}
              current={state.color}
              resetLabel="Standart rang"
              onPick={(value) => {
                if (value) chain().setTextColor(value).run();
                else chain().unsetTextColor().run();
                setColorOpen(null);
              }}
            />
          }
        >
          <button
            type="button"
            className={`adm-re-tool adm-re-tool--color${state.color ? ' is-active' : ''}`}
            aria-label="Matn rangi"
            aria-expanded={colorOpen === 'text'}
            title="Matn rangi"
            onMouseDown={(event) => event.preventDefault()}
          >
            A<span style={{ background: state.color ?? '#c73e15' }} aria-hidden="true" />
          </button>
        </Popover>
        <Popover
          trigger="click"
          open={colorOpen === 'background'}
          onOpenChange={(open) => setColorOpen(open ? 'background' : null)}
          content={
            <Swatches
              kind="background"
              colors={HIGHLIGHT_COLORS}
              current={state.highlight}
              resetLabel="Fonsiz"
              onPick={(value) => {
                if (value) chain().setHighlight(value).run();
                else chain().unsetHighlight().run();
                setColorOpen(null);
              }}
            />
          }
        >
          <button
            type="button"
            className={`adm-re-tool${state.highlight ? ' is-active' : ''}`}
            aria-label="Fon rangi"
            aria-expanded={colorOpen === 'background'}
            title="Fon rangi"
            onMouseDown={(event) => event.preventDefault()}
          >
            <MarkerIcon size={18} color={state.highlight ?? undefined} />
          </button>
        </Popover>
        <Sep />
        <ToolButton
          label="Chapga tekislash"
          pressed={state.align === 'left'}
          onClick={() => chain().unsetTextAlign().run()}
        >
          <AlignLeftIcon />
        </ToolButton>
        <ToolButton
          label="Markazga tekislash"
          pressed={state.align === 'center'}
          onClick={() => chain().setTextAlign('center').run()}
        >
          <AlignCenterIcon />
        </ToolButton>
        <ToolButton
          label="Oʻngga tekislash"
          pressed={state.align === 'right'}
          onClick={() => chain().setTextAlign('right').run()}
        >
          <AlignRightIcon />
        </ToolButton>
        <Sep />
        <ToolButton
          label="Belgili roʻyxat"
          pressed={state.bulletList}
          disabled={noBlocks}
          onClick={() => chain().toggleBulletList().run()}
        >
          <BulletListIcon />
        </ToolButton>
        <ToolButton
          label="Raqamli roʻyxat"
          pressed={state.orderedList}
          disabled={noBlocks}
          onClick={() => chain().toggleOrderedList().run()}
        >
          <OrderedListIcon />
        </ToolButton>
        <ToolButton
          label="Iqtibos"
          pressed={state.blockquote}
          disabled={noBlocks}
          onClick={() => chain().toggleBlockquote().run()}
        >
          <QuoteIcon />
        </ToolButton>
        <ToolButton
          label="Eslatma bloki"
          pressed={state.callout}
          disabled={noBlocks}
          onClick={() => (state.callout ? chain().lift('callout').run() : chain().wrapIn('callout').run())}
        >
          <CalloutIcon />
        </ToolButton>
        <ToolButton
          label="Savol-javob bloki"
          pressed={state.details}
          disabled={noBlocks && !state.details}
          onClick={() => (state.details ? chain().unsetDetails().run() : chain().setDetails().run())}
        >
          <DetailsIcon />
        </ToolButton>
        <ToolButton label="Ajratuvchi chiziq" disabled={noBlocks} onClick={() => chain().setHorizontalRule().run()}>
          <RuleIcon />
        </ToolButton>
        <Sep />
        <ToolButton
          label="Jadval"
          pressed={state.inTable}
          disabled={noBlocks || state.inTable}
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        >
          <TableIcon />
        </ToolButton>
        <ToolButton label="Rasm" disabled={noBlocks} onClick={pickImages}>
          <ImageIcon />
        </ToolButton>
        <ToolButton label="Video" disabled={noBlocks} onClick={() => openDialog({ kind: 'video' })}>
          <VideoIcon />
        </ToolButton>
        <ToolButton label="Tugma" disabled={noBlocks} onClick={() => openDialog({ kind: 'button' })}>
          <ButtonIcon />
        </ToolButton>
        <ToolButton label="Havola" shortcut="Ctrl+K" pressed={state.link} onClick={() => openDialog({ kind: 'link' })}>
          <LinkIcon />
        </ToolButton>
        {onTemplates && (
          <>
            <Sep />
            <button
              type="button"
              className="adm-re-tool adm-re-tool--outline"
              onMouseDown={(event) => event.preventDefault()}
              onClick={onTemplates}
            >
              <TemplatesIcon size={16} />
              <span>Shablonlar</span>
            </button>
          </>
        )}
        <span className="adm-re-toolbar__spacer" />
        {end}
        <ToolButton
          label="Bekor qilish"
          shortcut="Ctrl+Z"
          disabled={!state.canUndo}
          onClick={() => chain().undo().run()}
          className="adm-re-tool--muted"
        >
          <UndoIcon />
        </ToolButton>
        <ToolButton
          label="Qaytarish"
          shortcut="Ctrl+Shift+Z"
          disabled={!state.canRedo}
          onClick={() => chain().redo().run()}
          className="adm-re-tool--muted"
        >
          <RedoIcon />
        </ToolButton>
      </div>
      {state.inTable && (
        <div className="adm-re-toolbar adm-re-toolbar--context" role="toolbar" aria-label="Jadval">
          <span className="adm-re-toolbar__label">Jadval:</span>
          <TextTool label="Qator qoʻshish" onClick={() => chain().addRowAfter().run()} />
          <TextTool label="Qatorni oʻchirish" onClick={() => chain().deleteRow().run()} />
          <TextTool label="Ustun qoʻshish" onClick={() => chain().addColumnAfter().run()} />
          <TextTool label="Ustunni oʻchirish" onClick={() => chain().deleteColumn().run()} />
          <TextTool label="Sarlavha qatori" onClick={() => chain().toggleHeaderRow().run()} />
          <TextTool label="Birlashtirish" disabled={!state.canMerge} onClick={() => chain().mergeCells().run()} />
          <TextTool label="Ajratish" disabled={!state.canSplit} onClick={() => chain().splitCell().run()} />
          <TextTool label="Jadvalni oʻchirish" danger onClick={() => chain().deleteTable().run()} />
        </div>
      )}
      {!state.inTable && state.link && state.linkHref && (
        <div className="adm-re-toolbar adm-re-toolbar--context" role="toolbar" aria-label="Havola">
          <LinkIcon size={16} />
          <span className="adm-re-toolbar__href" title={state.linkHref}>
            {state.linkHref}
          </span>
          <TextTool label="Tahrirlash" onClick={() => openDialog({ kind: 'link' })} />
          <button
            type="button"
            className="adm-re-texttool"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => chain().extendMarkRange('link').unsetLink().run()}
          >
            <UnlinkIcon size={16} /> Olib tashlash
          </button>
        </div>
      )}
    </div>
  );
}

function TextTool({
  label,
  onClick,
  disabled,
  danger,
}: {
  label: string;
  onClick(): void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      className={`adm-re-texttool${danger ? ' is-danger' : ''}`}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {label}
    </button>
  );
}
