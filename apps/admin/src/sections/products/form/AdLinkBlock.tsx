import { App, Button, Input, Select } from 'antd';
import { useId, useState } from 'react';
import type { ProductLinks } from '@/api/products';
import { config } from '@/config';
import { AD_SOURCES, AD_TARGETS, buildAdLink, normalizeCampaign, type AdSource, type AdTarget } from './ad-link';
import { CopyIcon, QrIcon } from './icons';
import { QrDialog } from './QrDialog';

/** Brauzer ruxsat bermasa (http, eski Safari) — yashirin maydon orqali */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let copied = false;
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    }
    area.remove();
    return copied;
  }
}

export interface AdLinkBlockProps {
  /** Saqlangan mahsulot manzillari (API `links`); yangi mahsulotda — null */
  links: ProductLinks | null;
  /** Saytda ko'rinadimi (saqlangan holat «Nashr etilgan») */
  published: boolean;
  /** QR fayl nomi uchun */
  slug: string | null;
}

/**
 * «Reklama havolasi» (maket, TC8): mijoz tushadigan sahifa (buyurtma yoki mahsulot), manba va kampaniya → UTM
 * belgili tayyor havola, bir bosishda nusxalash va QR-kod. Oddiy variant — havolalar ro'yxati, natijalar va
 * reklamaga tayyorlik tekshiruvi ADM-12 da (shu komponentni kengaytiradi yoki o'rniga qo'yadi).
 */
export function AdLinkBlock({ links, published, slug }: AdLinkBlockProps) {
  const { message } = App.useApp();
  const id = useId();
  const [target, setTarget] = useState<AdTarget>('order');
  const [source, setSource] = useState<AdSource>('instagram');
  const [campaign, setCampaign] = useState('');
  const [qrOpen, setQrOpen] = useState(false);

  const path = links ? (target === 'order' ? links.orderPage.uz : links.productPage.uz) : null;
  const url = path ? buildAdLink({ siteUrl: config.siteUrl, path, source, campaign }) : null;
  const normalized = normalizeCampaign(campaign);
  const disabled = !links;

  const copy = async () => {
    if (!url) return;
    if (await copyText(url)) void message.success('Havola nusxalandi');
    else void message.error('Nusxalab boʻlmadi — havolani belgilab, oʻzingiz nusxalang');
  };

  return (
    <div className="adm-pf-adlink">
      <div className="adm-pf-segmented" role="group" aria-label="Mijoz qayerga tushadi">
        {AD_TARGETS.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={target === item.value}
            disabled={disabled}
            onClick={() => setTarget(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="adm-pf-two">
        <label className="adm-pf-label" htmlFor={`${id}-source`}>
          Manba
          <Select
            id={`${id}-source`}
            value={source}
            onChange={setSource}
            options={AD_SOURCES.map((item) => ({ value: item.value, label: item.label }))}
            disabled={disabled}
          />
        </label>
        <label className="adm-pf-label" htmlFor={`${id}-campaign`}>
          Kampaniya
          <Input
            id={`${id}-campaign`}
            value={campaign}
            onChange={(event) => setCampaign(event.target.value)}
            placeholder="kuzgi_aksiya"
            maxLength={200}
            disabled={disabled}
            aria-describedby={`${id}-campaign-note`}
          />
        </label>
      </div>
      <span id={`${id}-campaign-note`} className="adm-pf-hint">
        {campaign.trim() && normalized && normalized !== campaign.trim()
          ? `Havolada: ${normalized}`
          : 'Reklama natijasi (buyurtmalar) shu nom bilan hisoblanadi'}
      </span>

      <output
        className={url ? 'adm-pf-adlink__url' : 'adm-pf-adlink__url adm-pf-adlink__url--empty'}
        htmlFor={`${id}-source ${id}-campaign`}
        aria-live="polite"
      >
        {!links
          ? 'Mahsulot saqlangach havola tayyor boʻladi'
          : (url ?? 'Kampaniya nomini yozing — havola UTM belgilari bilan tayyor boʻladi')}
      </output>
      {links && !published ? (
        <p className="adm-pf-note adm-pf-note--warn">Mahsulot hali nashr etilmagan — havola saytda ochilmaydi.</p>
      ) : null}

      <div className="adm-pf-two">
        <Button type="primary" icon={<CopyIcon size={16} />} disabled={!url} onClick={() => void copy()}>
          Nusxalash
        </Button>
        <Button icon={<QrIcon size={16} />} disabled={!url} onClick={() => setQrOpen(true)}>
          QR-kod
        </Button>
      </div>

      {url ? (
        <QrDialog
          open={qrOpen}
          url={url}
          fileName={`qr-${slug ?? 'mahsulot'}-${source}`}
          onClose={() => setQrOpen(false)}
        />
      ) : null}
    </div>
  );
}
