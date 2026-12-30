#!/usr/bin/env node
/**
 * Builds the image set handed to Stempari for the Apple Wallet and Google
 * Wallet versions of the card, into brand/wallet/.
 *
 *   node scripts/build-wallet-assets.mjs
 *
 * Not part of the build: the output is uploaded in the Stempari dashboard,
 * never served by handycity.at. Committed so the set can be rebuilt when a
 * better source arrives, instead of someone upscaling a screenshot again,
 * which is how the card ended up with a 416×360 blur of the emblem.
 *
 * sharp is Astro's image dependency, already installed; nothing is added.
 *
 * The source is the largest logo the repository has ever held (512×341,
 * emblem ≈133 px). Every Apple size is at or below that; the Google programme
 * logo (660 px minimum) is not, so it is written as an interim file and
 * brand/README.md asks for the vector master.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const SOURCE = 'brand/source/handycity-logo-512-transparent.png';
// A JPEG of public/images/shop-innen-right.avif: sharp's bundled decoder
// rejects that AVIF's bitstream, so it was converted once with macOS sips.
// The straightest, least cluttered shop photo in the repository; the hero
// photo of the homepage is tilted and centred on a switched-off TV.
const STORE_PHOTO = 'brand/source/shop-innen-right.jpg';
const OUT = 'brand/wallet';

// The red disc with the Lindwurm and the phone, measured in SOURCE. The
// wordmark below it starts at y=185 and must not leak in: the current card
// logo shows a sliver of it along the bottom edge.
const EMBLEM = { left: 191, top: 53, width: 133, height: 131 };

const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** The emblem centred on a square canvas, `margin` of the side left free on each edge. */
async function emblemSquare({ margin, background }) {
  const side = Math.ceil(Math.max(EMBLEM.width, EMBLEM.height) / (1 - 2 * margin));
  const padX = side - EMBLEM.width;
  const padY = side - EMBLEM.height;
  const image = sharp(SOURCE)
    .extract(EMBLEM)
    .extend({
      left: Math.floor(padX / 2),
      right: Math.ceil(padX / 2),
      top: Math.floor(padY / 2),
      bottom: Math.ceil(padY / 2),
      background: CLEAR
    });
  const buffer = await (background === WHITE ? image.flatten({ background: WHITE }) : image).png().toBuffer();
  return { buffer, side };
}

async function writePng(buffer, size, file) {
  const target = path.join(OUT, file);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await sharp(buffer).resize(size, size, { kernel: 'lanczos3' }).png({ compressionLevel: 9 }).toFile(target);
  return { file: target, size };
}

const written = [];

// Apple: the store card shows the logo beside the logo text "Handycity Pass",
// so the emblem alone is the logo; a wordmark would repeat the name. 50 pt
// tall, transparent.
const appleLogo = await emblemSquare({ margin: 0.01, background: CLEAR });
for (const [scale, suffix] of [[1, ''], [2, '@2x'], [3, '@3x']]) {
  written.push(await writePng(appleLogo.buffer, 50 * scale, `apple/logo${suffix}.png`));
}

// Apple's icon size depends on which document you read: the PassKit guide
// says 29 pt, the current Pass Designer documentation 38 pt. Both sets.
for (const points of [38, 29]) {
  for (const [scale, suffix] of [[1, ''], [2, '@2x'], [3, '@3x']]) {
    written.push(await writePng(appleLogo.buffer, points * scale, `apple/icon-${points}pt/icon${suffix}.png`));
  }
}

// Google masks the programme logo to a circle. The emblem is itself a disc,
// but the phone reaches past its right edge, so it gets a margin and a white
// ground: on a card coloured like the emblem, a transparent logo would vanish.
const googleLogo = await emblemSquare({ margin: 0.06, background: WHITE });
written.push(await writePng(googleLogo.buffer, 660, 'google/program-logo-660-INTERIM.png'));

// Hero: Google recommends 1032×812. A photo rather than a stamp graphic: the
// hero is static, so a drawn stamp grid would show the same progress to every
// customer whatever their card says.
const hero = path.join(OUT, 'google/hero-1032x812.jpg');
await sharp(STORE_PHOTO)
  .resize(1032, 812, { fit: 'cover', position: 'centre', kernel: 'lanczos3' })
  .jpeg({ quality: 86, mozjpeg: true })
  .toFile(hero);
written.push({ file: hero, size: '1032×812' });

for (const { file, size } of written) {
  console.log(`${file}  ${typeof size === 'number' ? `${size}×${size}` : size}`);
}
const upscale = (660 / (googleLogo.side)).toFixed(1);
console.log(`\nNote: the Google logo is a ${upscale}× upscale of the source. Replace it from the vector master.`);
