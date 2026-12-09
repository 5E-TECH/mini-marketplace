import { App, Button, Checkbox, Input, Select } from 'antd';
import { useId, useState } from 'react';
import { createAdLink, type SavedAdLink } from '@/api/ad-links';
import { errorMessage } from '@/api/client';
import { COPY_FAILED, copyText } from '@/components/clipboard';
import { QrDialog } from '@/components/QrDialog';
import { AD_NAME_TOKEN, AD_SOURCES, AD_TARGETS, adNameApplies } from '@/sections/products/form/ad-link';
import { CopyIcon, QrIcon } from './icons';
import { LIST_LABEL, PAGE_KINDS, PageSelect, type PageKind } from './PagePicker';
import type { NewLinkForm } from './useNewLink';

interface NewLinkCardProps {
  form: NewLinkForm;
  /** Saqlangach (yangi yoki avvalgisi) — jadval yangilanadi, qator belgilanadi */
  onSaved(saved: SavedAdLink): void;
}

/** QR fayl nomi: `qr-paxta-futbolka-instagram`, `qr-bosh-sahifa-telegram` */
function qrFileName(form: NewLinkForm): string {
  const page = form.page;
  const name =
    !page || page.type === 'HOME'
      ? 'bosh-sahifa'
      : page.type === 'PROMOTION'
        ? `aksiya-${page.id}`
        : page.slug || 'havola';
  return `qr-${name}-${form.source}`;
}

/**
 * «Yangi havola» (maket AdminLinks): qaysi sahifaga, kampaniya, mijoz qayerga tushadi (faqat mahsulotda), manba,
 * e'lon nomi → tayyor havola, «Nusxalash va saqlash», QR-kod.
 */
export function NewLinkCard({ form, onSaved }: NewLinkCardProps) {
  const { message } = App.useApp();
  const id = useId();
  const [qrOpen, setQrOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const applies = adNameApplies(form.source);
  const trimmed = form.campaign.trim();

  const campaignNote = !trimmed
    ? 'Reklama natijasi (buyurtmalar) shu nom bilan hisoblanadi'
    : !form.normalized
      ? 'Kampaniya nomida kamida bitta harf yoki raqam boʻlsin'
      : form.normalized !== trimmed
        ? `Havolada: ${form.normalized}`
        : 'Reklama natijasi (buyurtmalar) shu nom bilan hisoblanadi';

  // Mahsulot formasidan kelgan mahsulot ochilmadi — boshqasi (yoki boshqa sahifa) tanlanguncha
  const prefillError = form.kind === 'PRODUCT' && !form.option ? form.prefillError : null;

  const placeholder =
    form.kind !== 'HOME' && !form.option
      ? `${LIST_LABEL[form.kind]}ni tanlang — havola shu sahifaga olib boradi`
      : 'Kampaniya nomini yozing — havola UTM belgilari bilan tayyor boʻladi';

  const save = async () => {
    const { url, input } = form;
    // Ikkinchi bosish — `loading` tugmasi (antd) uni o'tkazmaydi
    if (!url || !input) return;
    setSaving(true);
    // Nusxalash bosish ichida boshlanadi (Safari), saqlash — parallel
    const copying = copyText(url);
    const saving = createAdLink(input).then(
      (saved) => ({ saved, error: null }),
      (error: unknown) => ({ saved: null, error }),
    );
    const [copied, result] = await Promise.all([copying, saving]);
    setSaving(false);
    if (result.saved) onSaved(result.saved);
    if (!copied) void message.error(COPY_FAILED);
    if (result.error) {
      void message.error(
        copied
          ? `Havola nusxalandi, lekin saqlanmadi: ${errorMessage(result.error)}`
          : `Havola saqlanmadi: ${errorMessage(result.error)}`,
      );
    } else if (copied) {
      void message.success(
        result.saved?.created === false
          ? 'Havola nusxalandi. U roʻyxatda bor edi — yangi yozuv yaratilmadi'
          : 'Havola nusxalandi va saqlandi',
      );
    }
  };

  return (
    <section className="adm-card adm-al-card adm-al-new" aria-labelledby={`${id}-title`}>
      <h2 className="adm-al-card__title" id={`${id}-title`}>
        Yangi havola
      </h2>

      <div className="adm-al-fields">
        <div className="adm-al-label">
          <label htmlFor={`${id}-kind`}>Qaysi sahifaga</label>
          <Select<PageKind>
            id={`${id}-kind`}
            value={form.kind}
            onChange={form.setKind}
            options={PAGE_KINDS.map((item) => ({ value: item.value, label: item.label }))}
          />
        </div>
        {form.kind === 'HOME' ? null : (
          <div className="adm-al-label">
            <label htmlFor={`${id}-page`}>{LIST_LABEL[form.kind]}</label>
            <PageSelect
              key={form.kind}
              kind={form.kind}
              id={`${id}-page`}
              value={form.option}
              onChange={form.select}
              aria-describedby={prefillError ? `${id}-prefill` : undefined}
            />
            {prefillError ? (
              <span id={`${id}-prefill`} className="adm-al-hint adm-al-hint--error">
                {prefillError}
              </span>
            ) : null}
          </div>
        )}
        <div className="adm-al-label">
          <label htmlFor={`${id}-campaign`}>Kampaniya nomi</label>
          <Input
            id={`${id}-campaign`}
            value={form.campaign}
            onChange={(event) => form.setCampaign(event.target.value)}
            placeholder="kuzgi_aksiya"
            maxLength={200}
            autoComplete="off"
            aria-describedby={`${id}-campaign-note`}
            aria-invalid={trimmed !== '' && !form.normalized ? true : undefined}
          />
          <span
            id={`${id}-campaign-note`}
            className={trimmed && !form.normalized ? 'adm-al-hint adm-al-hint--error' : 'adm-al-hint'}
          >
            {campaignNote}
          </span>
        </div>
      </div>

      {/* C: kategoriya, aksiya yoki bosh sahifa — sahifa turi tanlovi yo'q */}
      {form.kind === 'PRODUCT' ? (
        <div className="adm-al-group">
          <span className="adm-al-group__label" id={`${id}-landing`}>
            Mijoz qayerga tushadi
          </span>
          <div className="adm-al-landing" role="group" aria-labelledby={`${id}-landing`}>
            {AD_TARGETS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={form.landing === item.value}
                onClick={() => form.setLanding(item.value)}
              >
                <span className="adm-al-landing__label">{item.label}</span>
                <span className="adm-al-landing__hint">{item.hint}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="adm-al-group">
        <span className="adm-al-group__label" id={`${id}-source`}>
          Manba
        </span>
        <div className="adm-al-sources" role="group" aria-labelledby={`${id}-source`}>
          {AD_SOURCES.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={form.source === item.value}
              onClick={() => form.setSource(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <Checkbox
        className="adm-al-check"
        checked={form.adName && applies}
        disabled={!applies}
        onChange={(event) => form.setAdName(event.target.checked)}
      >
        Eʼlon nomini avtomatik qoʻshish{' '}
        <span className="adm-al-check__note">
          {applies
            ? `— Meta har bir eʼlon nomini ${AD_NAME_TOKEN} oʻrniga oʻzi qoʻyadi`
            : '— Telegram oʻz kanalingiz: eʼlon nomi qoʻshilmaydi'}
        </span>
      </Checkbox>

      <div className="adm-al-group">
        <span className="adm-al-group__label" id={`${id}-url`}>
          Tayyor havola
        </span>
        <output
          className={form.url ? 'adm-al-url' : 'adm-al-url adm-al-url--empty'}
          aria-labelledby={`${id}-url`}
          aria-live="polite"
        >
          {form.url ?? placeholder}
        </output>
      </div>

      <div className="adm-al-actions">
        <Button type="primary" icon={<CopyIcon />} disabled={!form.url} loading={saving} onClick={() => void save()}>
          Nusxalash va saqlash
        </Button>
        <Button icon={<QrIcon />} disabled={!form.url} onClick={() => setQrOpen(true)}>
          QR-kod
        </Button>
      </div>

      {form.url ? (
        <QrDialog open={qrOpen} url={form.url} fileName={qrFileName(form)} onClose={() => setQrOpen(false)} />
      ) : null}
    </section>
  );
}
