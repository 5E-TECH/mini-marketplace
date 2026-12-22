import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NetworkError } from '@/api/client';
import type { MediaItem, UploadOptions } from '@/api/media';
import { imageFile } from '@/test/fake-product-form';
import { NoWave } from '@/test/no-wave';
import { ImagesField, type UploadsSummary } from '../ImagesField';
import type { FormImage } from '../values';
import type { BannerDesign, BannerTexts, PhotoFit } from './designs';

// Canvas jsdom'da yo'q: chizish soxta — qaysi surat, dizayn va matn bilan chaqirilgani tekshiriladi
const draw = vi.hoisted(() => ({
  loadBannerFonts: vi.fn(async () => {}),
  loadBannerPhoto: vi.fn(async (source: Blob | string) => ({
    image: { source } as unknown as HTMLImageElement,
    width: 800,
    height: 1000,
    edge: '#ffffff',
  })),
  bannerPreview: vi.fn(
    (design: BannerDesign, _photo: unknown, _texts: BannerTexts, _fit: PhotoFit) =>
      `data:image/jpeg;base64,${design.id}`,
  ),
  bannerFile: vi.fn(
    async (_design: BannerDesign, _photo: unknown, _texts: BannerTexts, _fit: PhotoFit, name: string) =>
      new File(['banner'], name, { type: 'image/jpeg' }),
  ),
}));
vi.mock('./render', () => draw);

const media = vi.hoisted(() => ({ uploadMedia: vi.fn() }));
vi.mock('@/api/media', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/media')>()),
  uploadMedia: media.uploadMedia,
}));

let nextId = 1;
const mediaFor = (file: File) =>
  ({ id: nextId, url: `https://cdn.test/media/${nextId++}/${file.name}` }) as unknown as MediaItem;
const image = (mediaId: number): FormImage => ({
  mediaId,
  url: `https://cdn.test/media/${mediaId}/original.jpg`,
  thumbnailUrl: `https://cdn.test/media/${mediaId}/thumb.webp`,
  altUz: null,
  altRu: null,
});

const NAME = 'Spanish Gold Fly — ayollar uchun tomchilar';

function Harness({
  initial = [],
  productName = NAME,
  onChange,
  onUploadsChange,
}: {
  initial?: FormImage[];
  productName?: string;
  onChange?(value: FormImage[]): void;
  onUploadsChange?(summary: UploadsSummary): void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <NoWave>
      <AntApp>
        <ImagesField
          value={value}
          productName={productName}
          onUploadsChange={onUploadsChange}
          onChange={(next) => {
            setValue(next);
            onChange?.(next);
          }}
        />
      </AntApp>
    </NoWave>
  );
}

const addFiles = (files: File[]) =>
  fireEvent.change(document.querySelector<HTMLInputElement>('.adm-pf-images input[type="file"]')!, {
    target: { files },
  });
const offer = () => screen.findByRole('group', { name: 'Banner tanlang' });
/** Oyna sarlavhasi bo'yicha (testda antd useId bir xil — nom bo'yicha topib bo'lmaydi) */
const dialog = async () => {
  const title = await screen.findByText('Banner yasash', { selector: '.ant-modal-title' });
  return title.closest<HTMLElement>('[role="dialog"]')!;
};
const addButton = (box: HTMLElement) => within(box).getByRole('button', { name: /Banner qoʻshish|Yuklanmoqda…/ });
const tiles = () =>
  [...document.querySelectorAll<HTMLElement>('.adm-pf-cell[data-media-id]')].map((cell) =>
    Number(cell.dataset.mediaId),
  );

beforeEach(() => {
  nextId = 1;
  media.uploadMedia.mockImplementation(async (files: File[]) => files.map(mediaFor));
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('banner: yuklangan suratdan', () => {
  it('rasm yuklangach — shu suratdan 6 ta banner taklif qilinadi, sarlavha va yorliq mahsulot nomidan', async () => {
    render(<Harness />);
    const photo = imageFile('surat.jpg');
    addFiles([photo]);
    const box = await offer();
    expect(within(box).getAllByRole('button', { name: /bannerini tanlash$/ })).toHaveLength(6);
    await waitFor(() => expect(box.querySelectorAll('img')).toHaveLength(6));
    // Yangi yuklangan fayl — to'g'ridan-to'g'ri (havola orqali emas)
    expect(draw.loadBannerPhoto).toHaveBeenCalledWith(photo);
    const texts = draw.bannerPreview.mock.calls[0]?.[2];
    expect(texts).toMatchObject({ title: 'Spanish Gold Fly', tag: 'Ayollar uchun tomchilar' });
    expect(texts?.features.map((feature) => feature.text)).toEqual([
      '',
      'Koʻrib, keyin toʻlaysiz',
      'Toshkent va viloyatlarga yetkazamiz',
    ]);
  });

  it('tanlangan dizayn → oyna; matn tuzatilib «Banner qoʻshish» — banner asosiy rasm, surat ikkinchi', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    addFiles([imageFile('surat.jpg')]);
    fireEvent.click(within(await offer()).getByRole('button', { name: '«Tun» bannerini tanlash' }));

    const box = await dialog();
    expect(within(box).getByRole('radio', { name: 'Tun' })).toBeChecked();
    expect(within(box).getByLabelText('Sarlavha')).toHaveValue('Spanish Gold Fly');
    fireEvent.change(within(box).getByLabelText('Sarlavha'), { target: { value: 'Gold Fly' } });
    fireEvent.change(within(box).getByLabelText('Yorliq'), { target: { value: '' } });
    fireEvent.change(within(box).getByLabelText('1-afzallik'), { target: { value: '18+ mahsulot' } });
    await waitFor(() => expect(addButton(box)).toBeEnabled());
    fireEvent.click(addButton(box));

    await waitFor(() => expect(tiles()).toEqual([2, 1]));
    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ mediaId: 2, url: 'https://cdn.test/media/2/banner-gold-fly-night.jpg' }),
      expect.objectContaining({ mediaId: 1 }),
    ]);
    const [design, , texts, fit, name] = draw.bannerFile.mock.calls[0]!;
    expect(design.id).toBe('night');
    expect(texts).toMatchObject({ title: 'Gold Fly', tag: '' });
    expect(texts.features[0]).toEqual({ icon: 'box', text: '18+ mahsulot' });
    expect(fit).toBe('auto');
    expect(name).toBe('banner-gold-fly-night.jpg');
    expect(media.uploadMedia).toHaveBeenLastCalledWith(
      [expect.objectContaining({ name: 'banner-gold-fly-night.jpg', type: 'image/jpeg' })],
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    // Taklif yopildi, keyingi banner — tugma orqali
    expect(screen.queryByRole('group', { name: 'Banner tanlang' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Banner yasash' })).toBeInTheDocument();
    expect(document.querySelector('.adm-pf-images [role="status"]')).toHaveTextContent(
      'Banner qoʻshildi va asosiy rasm qilindi',
    );
  });

  it('dizayn, surat joylashuvi va belgi oynada almashtiriladi', async () => {
    render(<Harness />);
    addFiles([imageFile('surat.jpg')]);
    fireEvent.click(within(await offer()).getByRole('button', { name: '«Oltin» bannerini tanlash' }));
    const box = await dialog();
    fireEvent.click(within(box).getByRole('radio', { name: 'Pushti' }));
    fireEvent.click(within(box).getByText('Butunligicha'));
    // Belgi: «Quti» → «Qalqon»
    fireEvent.mouseDown(within(box).getByRole('combobox', { name: '1-afzallik belgisi' }));
    const options = await screen.findAllByTitle('Qalqon');
    fireEvent.click(options.find((element) => element.classList.contains('ant-select-item-option'))!);
    fireEvent.change(within(box).getByLabelText('1-afzallik'), { target: { value: '18+ mahsulot' } });
    await waitFor(() => expect(within(box).getByRole('img', { name: '«Pushti» banneri' })).toBeInTheDocument());
    fireEvent.click(addButton(box));
    await waitFor(() => expect(draw.bannerFile).toHaveBeenCalled());
    const [design, , texts, fit] = draw.bannerFile.mock.calls[0]!;
    expect(design.id).toBe('rose');
    expect(fit).toBe('contain');
    expect(texts.features[0]).toEqual({ icon: 'shield', text: '18+ mahsulot' });
  });

  it('taklif yopilsa — fokus «Banner yasash» tugmasiga oʻtadi (yoʻqolmaydi)', async () => {
    render(<Harness />);
    addFiles([imageFile('surat.jpg')]);
    const close = within(await offer()).getByRole('button', { name: 'Banner taklifini yopish' });
    close.focus();
    fireEvent.click(close);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Banner yasash' })).toHaveFocus());
  });

  it('galereyani toʻldirgan yuklashdan keyin taklif chiqmaydi; oynada sababi yoziladi', async () => {
    render(<Harness initial={Array.from({ length: 8 }, (_, index) => image(100 + index))} />);
    // Ikkinchi fayl yuklanib turibdi: 8 + 1 + 1 (navbatda) — joy yo'q
    media.uploadMedia
      .mockImplementationOnce(async (files: File[]) => files.map(mediaFor))
      .mockImplementationOnce(() => new Promise(() => {}));
    addFiles([imageFile('birinchi.jpg'), imageFile('ikkinchi.jpg')]);
    await waitFor(() => expect(tiles()).toHaveLength(9));
    expect(screen.queryByRole('group', { name: 'Banner tanlang' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Banner yasash' }));
    const box = await dialog();
    expect(within(box).getByText('Yuklanayotgan rasmlar bilan galereya toʻladi')).toBeInTheDocument();
    expect(addButton(box)).toBeDisabled();
  });

  it('taklif yopilsa — keyingi yuklashda qayta chiqmaydi; «Banner yasash» birinchi suratni oladi, boshqasini tanlasa boʻladi', async () => {
    render(<Harness />);
    const first = imageFile('birinchi.jpg');
    const second = imageFile('ikkinchi.jpg');
    addFiles([first]);
    fireEvent.click(within(await offer()).getByRole('button', { name: 'Banner taklifini yopish' }));
    expect(screen.queryByRole('group', { name: 'Banner tanlang' })).not.toBeInTheDocument();

    addFiles([second]);
    await waitFor(() => expect(tiles()).toEqual([1, 2]));
    expect(screen.queryByRole('group', { name: 'Banner tanlang' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Banner yasash' }));
    const box = await dialog();
    expect(within(box).getByRole('radio', { name: '1-rasm' })).toBeChecked();
    await waitFor(() => expect(draw.loadBannerPhoto).toHaveBeenLastCalledWith(first));
    fireEvent.click(within(box).getByRole('radio', { name: '2-rasm' }));
    await waitFor(() => expect(draw.loadBannerPhoto).toHaveBeenLastCalledWith(second));
  });
});

describe('banner: avvaldan bor rasmlar', () => {
  it('saqlangan surat — havoladan ochiladi; galereya toʻla boʻlsa — qoʻshib boʻlmaydi', async () => {
    const onChange = vi.fn();
    render(<Harness initial={Array.from({ length: 10 }, (_, index) => image(index + 1))} onChange={onChange} />);
    expect(screen.queryByRole('group', { name: 'Banner tanlang' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Banner yasash' }));
    const box = await dialog();
    await waitFor(() => expect(draw.loadBannerPhoto).toHaveBeenCalledWith('https://cdn.test/media/1/original.jpg'));
    expect(within(box).getByText('Galereyada 10 ta rasm bor')).toBeInTheDocument();
    await waitFor(() => expect(box.querySelector('.adm-pf-maker__preview img')).not.toBeNull());
    expect(addButton(box)).toBeDisabled();
    expect(media.uploadMedia).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('banner yuklanmasa — xato oynada, galereya oʻzgarmaydi; forma uni yuklanmagan rasm deb biladi', async () => {
    const onChange = vi.fn();
    const onUploadsChange = vi.fn();
    render(<Harness initial={[image(7)]} onChange={onChange} onUploadsChange={onUploadsChange} />);
    media.uploadMedia.mockRejectedValueOnce(new NetworkError());
    fireEvent.click(screen.getByRole('button', { name: 'Banner yasash' }));
    const box = await dialog();
    await waitFor(() => expect(addButton(box)).toBeEnabled());
    fireEvent.click(addButton(box));
    await waitFor(() => expect(within(box).getByRole('alert')).toHaveTextContent(new NetworkError().message));
    expect(onChange).not.toHaveBeenCalled();
    expect(tiles()).toEqual([7]);
    expect(addButton(box)).toBeEnabled();
    // Navbatdagi saqlash «Ularsiz saqlaysizmi?» deb so'raydi; oyna yopilsa — hisobdan chiqadi
    expect(onUploadsChange).toHaveBeenLastCalledWith({ pending: 0, failed: 1 });
    fireEvent.click(within(box).getByRole('button', { name: 'Bekor qilish' }));
    await waitFor(() => expect(onUploadsChange).toHaveBeenLastCalledWith({ pending: 0, failed: 0 }));
  });

  it('yuklanayotganda forma kutadi; «Bekor qilish» — yuklash toʻxtaydi, xato chiqmaydi', async () => {
    const onChange = vi.fn();
    const onUploadsChange = vi.fn();
    render(<Harness initial={[image(7)]} onChange={onChange} onUploadsChange={onUploadsChange} />);
    let signal: AbortSignal | undefined;
    media.uploadMedia.mockImplementationOnce(
      (_files: File[], options: UploadOptions) =>
        new Promise((_resolve, reject) => {
          signal = options.signal;
          options.signal?.addEventListener('abort', () => reject(new DOMException('Bekor', 'AbortError')));
        }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Banner yasash' }));
    const box = await dialog();
    await waitFor(() => expect(addButton(box)).toBeEnabled());
    fireEvent.click(addButton(box));
    await waitFor(() => expect(onUploadsChange).toHaveBeenLastCalledWith({ pending: 1, failed: 0 }));
    expect(signal?.aborted).toBe(false);

    fireEvent.click(within(box).getByRole('button', { name: 'Bekor qilish' }));
    expect(signal?.aborted).toBe(true);
    await waitFor(() => expect(onUploadsChange).toHaveBeenLastCalledWith({ pending: 0, failed: 0 }));
    expect(within(box).queryByRole('alert')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('surat ochilmasa — sababi koʻrinadi, qoʻshish tugmasi oʻchiq', async () => {
    draw.loadBannerPhoto.mockRejectedValueOnce(new Error('Rasmni ochib boʻlmadi'));
    render(<Harness initial={[image(9)]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Banner yasash' }));
    const box = await dialog();
    await waitFor(() => expect(within(box).getByRole('alert')).toHaveTextContent('Rasmni ochib boʻlmadi'));
    expect(within(box).getByRole('alert').textContent).not.toMatch(/boʻlmadi.*boʻlmadi/);
    expect(addButton(box)).toBeDisabled();
  });
});
