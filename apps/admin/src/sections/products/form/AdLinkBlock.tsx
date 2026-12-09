import { App, Button, Checkbox, Input, Select } from 'antd';
import { useId, useState } from 'react';
import { Link } from 'react-router';
import { createAdLink } from '@/api/ad-links';
import { errorMessage } from '@/api/client';
import type { ProductLinks } from '@/api/products';
import { SECTIONS } from '@/app/sections';
import { canAccess } from '@/auth/roles';
import { useAdmin } from '@/auth/session';
import { COPY_FAILED, copyText } from '@/components/clipboard';
import { QrDialog } from '@/components/QrDialog';
import { config } from '@/config';
import { adLinksPrefillUrl } from '@/sections/ad-links/paths';
import {
  AD_NAME_TOKEN,
  AD_SOURCES,
  AD_TARGETS,
  adNameApplies,
  buildAdLink,
  normalizeCampaign,
  type AdSource,
  type AdTarget,
} from './ad-link';
import { CopyIcon, QrIcon } from './icons';

export interface AdLinkBlockProps {
  /** Saqlangan mahsulot manzillari (API `links`); yangi mahsulotda — null */
  links: ProductLinks | null;
  /** Saytda ko'rinadimi (saqlangan holat «Nashr etilgan») */
  published: boolean;
  /** QR fayl nomi uchun */
  slug: string | null;
  /** Saqlangan mahsulot ID si — Administrator nusxalaganda havola «Reklama havolalari» ro'yxatiga saqlanadi */
  productId?: number | null;
}

/**
 * «Reklama havolasi» (maket AdminProduct, TC8; ADM-12 bilan bir xil tanlov): mijoz tushadigan sahifa (buyurtma yoki
 * mahsulot), manba, kampaniya va e'lon nomi → UTM belgili tayyor havola, bir bosishda nusxalash va QR-kod.
 * Administrator nusxalaganda havola «Reklama havolalari» ro'yxatiga ham saqlanadi (natijalari o'sha jadvalda,
 * takror yozuv yaratilmaydi); Menejer uchun — faqat nusxalash (ro'yxat va tayyorlik faqat Administratorga ochiq).
 */
export function AdLinkBlock({ links, published, slug, productId = null }: AdLinkBlockProps) {
  const { message } = App.useApp();
  const admin = useAdmin();
  const id = useId();
  const [target, setTarget] = useState<AdTarget>('order');
  const [source, setSource] = useState<AdSource>('instagram');
  const [campaign, setCampaign] = useState('');
  const [adName, setAdName] = useState(true);
  const [qrOpen, setQrOpen] = useState(false);
  // Saqlanayotganda tugma band (spinner) — ikkinchi bosish ko'rinadi, jim yutilmaydi
  const [copying, setCopying] = useState(false);

  const canSave = canAccess(admin.role, SECTIONS.adLinks.roles) && productId !== null;
  const path = links ? (target === 'order' ? links.orderPage.uz : links.productPage.uz) : null;
  const url = path ? buildAdLink({ siteUrl: config.siteUrl, path, source, campaign, adName }) : null;
  const normalized = normalizeCampaign(campaign);
  const applies = adNameApplies(source);
  const disabled = !links;

  const copy = async () => {
    if (!url) return;
    setCopying(true);
    // Nusxalash bosish ichida boshlanadi (Safari), saqlash — parallel
    const copied = copyText(url);
    const saving =
      canSave && productId !== null
        ? createAdLink({
            target: { type: target === 'order' ? 'ORDER_PAGE' : 'PRODUCT_PAGE', productId },
            source,
            campaign,
            adName,
            locale: 'uz',
          }).then(
            () => null,
            (error: unknown) => error,
          )
        : Promise.resolve(null);
    const [ok, saveError] = await Promise.all([copied, saving]);
    setCopying(false);
    if (!ok) void message.error(COPY_FAILED);
    else if (saveError)
      void message.warning(`Havola nusxalandi, lekin roʻyxatga saqlanmadi: ${errorMessage(saveError)}`);
    else void message.success(canSave ? 'Havola nusxalandi va roʻyxatga saqlandi' : 'Havola nusxalandi');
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
            autoComplete="off"
            disabled={disabled}
            aria-describedby={`${id}-campaign-note`}
          />
        </label>
      </div>
      <span id={`${id}-campaign-note`} className="adm-pf-hint">
        {campaign.trim() && !normalized
          ? 'Kampaniya nomida kamida bitta harf yoki raqam boʻlsin'
          : campaign.trim() && normalized !== campaign.trim()
            ? `Havolada: ${normalized}`
            : 'Reklama natijasi (buyurtmalar) shu nom bilan hisoblanadi'}
      </span>

      <Checkbox
        className="adm-pf-adlink__adname"
        checked={adName && applies}
        disabled={disabled || !applies}
        onChange={(event) => setAdName(event.target.checked)}
      >
        Eʼlon nomini avtomatik qoʻshish
        <span className="adm-pf-hint">
          {applies
            ? `Meta har bir eʼlon nomini ${AD_NAME_TOKEN} oʻrniga oʻzi qoʻyadi`
            : 'Telegram oʻz kanalingiz: eʼlon nomi qoʻshilmaydi'}
        </span>
      </Checkbox>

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
        <Button
          type="primary"
          icon={<CopyIcon size={16} />}
          disabled={!url}
          loading={copying}
          onClick={() => void copy()}
        >
          Nusxalash
        </Button>
        <Button icon={<QrIcon size={16} />} disabled={!url} onClick={() => setQrOpen(true)}>
          QR-kod
        </Button>
      </div>

      {canSave && productId !== null ? (
        <Link
          className="adm-pf-link adm-pf-adlink__more"
          to={adLinksPrefillUrl({ productId, landing: target, source, campaign, adName })}
        >
          Reklamaga tayyorlik va natijalar
        </Link>
      ) : null}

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
