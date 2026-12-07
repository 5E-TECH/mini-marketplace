import Link from 'next/link';
import { hasRichContent, RichText } from '@/components/rich-text/RichText';
import { localePath, type Locale } from '@/i18n/config';
import type { Translate } from '@/i18n/translator';
import type { ShopInfo, SitePage } from '@/lib/api/types';
import { formatPageDate } from '@/lib/static-page';
import { ContactCards } from './ContactCards';
import { DeliveryPrices } from './DeliveryPrices';
import { HelpCard } from './HelpCard';
import { PagesNav } from './PagesNav';
import { ShopMap } from './ShopMap';

interface Props {
  locale: Locale;
  t: Translate;
  page: SitePage;
  /** Chap menyu — footerdagi sahifalar */
  pages: { slug: string; title: string }[];
  /** Header/footer bilan bir xil kontaktlar (yordam kartasi uchun) */
  shop: ShopInfo;
}

/**
 * Statik sahifalar shabloni (FE-11): Biz haqimizda, Yetkazib berish va to'lov, Aloqa, oferta, maxfiylik va
 * admin qo'shgan boshqa sahifalar. Matn — admin muharriridan; «Yetkazib berish» sahifasida narxlar jadvali,
 * «Aloqa» sahifasida kontakt kartalari va xarita (API ularni shu sahifalarga qo'shib beradi).
 * Desktop: chapda sahifalar menyusi va «Savolingiz qoldimi?» kartasi (DesktopContact); mobil: sahifa oxirida
 * Telegram va qo'ng'iroq tugmalari (MobileInfo).
 */
export function StaticPageView({ locale, t, page, pages, shop }: Props) {
  const updated = formatPageDate(page.updatedAt, t);
  const contacts = page.contacts;
  const hasText = hasRichContent(page.content);

  return (
    <main className="mx-auto w-full max-w-[1280px] px-4 pt-3.5 md:px-8 md:pt-5">
      <nav aria-label={t('staticPage.breadcrumbs')} className="text-caption text-muted">
        <ol className="flex flex-wrap items-center gap-x-1.5">
          <li className="flex items-center gap-1.5">
            <Link
              href={localePath(locale)}
              className="relative text-muted no-underline after:absolute after:-inset-x-1 after:-inset-y-[13px] hover:text-ink"
            >
              {t('common.home')}
            </Link>
            <span aria-hidden="true">›</span>
          </li>
          <li aria-current="page" className="min-w-0 break-words">
            {page.title}
          </li>
        </ol>
      </nav>

      <div className="mt-1.5 md:mt-6 md:grid md:grid-cols-[minmax(200px,260px)_minmax(0,1fr)] md:items-start md:gap-12">
        <aside className="hidden flex-col gap-5 md:sticky md:top-24 md:flex">
          <PagesNav locale={locale} t={t} pages={pages} current={page.slug} />
          <HelpCard t={t} shop={shop} variant="aside" />
        </aside>

        <article className="flex min-w-0 flex-col gap-7 md:gap-8">
          <header className="flex flex-col gap-1.5 md:gap-2">
            <h1 className="font-display text-[26px] leading-8 font-extrabold break-words md:text-[40px] md:leading-[48px]">
              {page.title}
            </h1>
            {/* Matn so'ralgan tilda emas (ruscha yo'q). `fallback` ruscha sarlavha yo'qligida ham true — matn esa ruscha */}
            {page.locale !== locale && <p className="text-sm leading-5 text-muted">{t('staticPage.fallback')}</p>}
            {updated && <p className="text-caption text-muted">{t('staticPage.updatedAt', { date: updated })}</p>}
          </header>

          {contacts && (
            <div className="flex flex-wrap items-stretch gap-5">
              <ContactCards t={t} shop={contacts} />
              {contacts.address && <ShopMap address={contacts.address} name={contacts.name} />}
            </div>
          )}

          {page.delivery && <DeliveryPrices locale={locale} t={t} delivery={page.delivery} />}

          {hasText ? (
            <RichText doc={page.content} locale={locale} lang={page.locale} className="md:max-w-[760px]" />
          ) : (
            !contacts && !page.delivery && <p className="text-body text-muted">{t('staticPage.empty')}</p>
          )}

          {/* «Aloqa» sahifasida kontaktlar allaqachon kartalarda */}
          {!contacts && <HelpCard t={t} shop={shop} variant="inline" className="md:hidden" />}
        </article>
      </div>
    </main>
  );
}
