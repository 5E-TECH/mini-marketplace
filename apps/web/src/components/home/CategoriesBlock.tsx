import Image from 'next/image';
import Link from 'next/link';
import { CategoryIcon } from '@/components/icons';
import { getT } from '@/i18n';
import { localePath, type Locale } from '@/i18n/config';
import { getMenuCategories } from '@/lib/api/catalog';
import { SectionHeader } from './SectionHeader';

/**
 * «Kategoriyalar» bloki: admin «bosh sahifada» deb belgilagan yuqori darajali kategoriyalar.
 * Mobil — gorizontal suriladigan qator (o'ng chetga taqaladi), desktop — to'r. Mahsulotlar soni ko'rsatilmaydi.
 * Ikonka yuklanmagan bo'lsa — umumiy belgi. Kategoriya yo'q yoki olinmasa — blok chiqmaydi.
 */
export async function CategoriesBlock({ locale, title }: { locale: Locale; title: string }) {
  const categories = await getMenuCategories(locale).catch((error: unknown) => {
    console.error('[home] CATEGORIES:', error);
    return [];
  });
  const items = categories.filter((category) => category.showOnHome);
  if (!items.length) return null;
  const t = getT(locale);

  return (
    <section aria-labelledby="home-categories">
      <SectionHeader
        id="home-categories"
        title={title}
        href={localePath(locale, '/catalog')}
        mobileLabel={t('home.all')}
        desktopLabel={t('header.allCategories')}
        className="mb-3 px-4 md:px-0"
      />
      {/* Oxiridagi ::after — so'nggi kartochkadan keyin 16 px (barcha brauzerlarda; padding-right surilishda yo'qolardi) */}
      <ul className="relative -my-1 flex gap-3 overflow-x-auto py-1 pl-4 scrollbar-none after:w-1 after:shrink-0 after:content-[''] md:my-0 md:grid md:grid-cols-[repeat(auto-fill,minmax(180px,1fr))] md:gap-4 md:overflow-visible md:p-0 md:after:content-none">
        {items.map((category) => (
          // Kenglik 72 px dan, uzun so'z («Aksessuarlar») bo'linmasdan sig'guncha kengayadi (ko'pi bilan 96 px)
          <li key={category.slug} className="max-w-24 min-w-[72px] shrink-0 md:max-w-none md:min-w-0">
            <Link
              href={localePath(locale, `/catalog/${category.slug}`)}
              className="flex flex-col items-center gap-2 text-ink no-underline hover:text-ink md:items-stretch md:gap-2.5"
            >
              <span className="grid size-16 place-items-center rounded-panel bg-surface text-brand md:h-35 md:w-full md:rounded-[18px]">
                {category.icon ? (
                  <Image
                    src={category.icon.url}
                    alt=""
                    width={44}
                    height={44}
                    className="size-7 object-contain md:size-11"
                  />
                ) : (
                  <CategoryIcon size={28} className="md:size-11" />
                )}
              </span>
              <span className="line-clamp-2 w-full text-center text-xs leading-4 font-medium break-words md:text-left md:text-base md:leading-6 md:font-semibold">
                {category.name}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
