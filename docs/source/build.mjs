/*
 * Draws the flowcharts and writes the Word documents: `npm run docs:build`.
 * Edit the text in docs/source, never the .docx files, which this replaces.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { marked } from 'marked';
import {
  AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel, ImageRun, LevelFormat, Packer, PageNumber,
  PageOrientation, Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType
} from 'docx';

const SOURCE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.dirname(SOURCE);
const FONT = 'Arial';
const INK = '17211C';
const GREEN = '0B5D3B';
const PAGE = { width: 11906, height: 16838, margin: 1134 }; // A4 with 2 cm margins
const PORTRAIT_WIDTH = PAGE.width - 2 * PAGE.margin;
const LANDSCAPE_WIDTH = PAGE.height - 2 * PAGE.margin;
const isWide = (token) =>
  token.type === 'table' && (token.header.length > 7 || (token.header.length > 3 && token.raw.length > 3000));

async function drawFlowcharts() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 2, viewport: { width: 1400, height: 1000 } });
  await page.setContent('<body style="margin:0;background:#fff"><div id="out" style="display:inline-block;padding:12px"></div>');
  await page.addScriptTag({ path: path.join(path.dirname(createRequire(import.meta.url).resolve('mermaid')), 'mermaid.min.js') });
  fs.mkdirSync(path.join(OUT, 'flowcharts'), { recursive: true });
  for (const file of fs.readdirSync(path.join(SOURCE, 'flowcharts')).filter((f) => f.endsWith('.mmd')).sort()) {
    const text = fs.readFileSync(path.join(SOURCE, 'flowcharts', file), 'utf8');
    await page.evaluate(async (text) => {
      window.mermaid.initialize({
        startOnLoad: false,
        theme: 'base',
        themeVariables: {
          fontFamily: 'Arial', fontSize: '21px', primaryColor: '#e3f0e9', primaryBorderColor: '#17211c',
          primaryTextColor: '#17211c', lineColor: '#17211c', edgeLabelBackground: '#ffffff', noteBkgColor: '#ffd84a',
          clusterBkg: '#f3f5f3', clusterBorder: '#17211c'
        },
        flowchart: { useMaxWidth: false, wrappingWidth: 560, nodeSpacing: 30, rankSpacing: 20, padding: 8 },
        sequence: { useMaxWidth: false, actorMargin: 30, width: 130, messageMargin: 28 }
      });
      const { svg } = await window.mermaid.render('chart', text);
      document.getElementById('out').innerHTML = svg;
    }, text);
    await page.locator('#out').screenshot({ path: path.join(OUT, 'flowcharts', file.replace('.mmd', '.png')) });
  }
  await browser.close();
}

const decode = (s) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Turns marked's inline tokens into Word text runs. */
function runs(tokens = [], style = {}) {
  return tokens.flatMap((t) => {
    if (t.type === 'strong') return runs(t.tokens, { ...style, bold: true });
    if (t.type === 'em') return runs(t.tokens, { ...style, italics: true });
    if (t.type === 'codespan') return new TextRun({ ...style, text: decode(t.text), font: 'Courier New' });
    if (t.type === 'br') return new TextRun({ ...style, break: 1 });
    if (t.type === 'link') {
      // Links between the documents become plain text, because they are separate Word files.
      if (!/^https?:/.test(t.href)) return runs(t.tokens, style);
      return new ExternalHyperlink({ link: t.href, children: runs(t.tokens, { ...style, color: '0B57D0', underline: {} }) });
    }
    if (t.tokens) return runs(t.tokens, style);
    return new TextRun({ ...style, text: decode(t.text ?? t.raw).replace(/\b([A-Z]{1,3})-(\d\d)\b/g, '$1\u2011$2') });
  });
}

function table(token) {
  const TEXT_WIDTH = isWide(token) ? LANDSCAPE_WIDTH : PORTRAIT_WIDTH;
  const rows = [token.header, ...token.rows];
  // Columns share the page by how much they hold, but never less than their longest word needs.
  const longestWord = token.header.map((_, c) => Math.max(...rows.map((r) => Math.max(...r[c].text.split(/[\s/]+/).map((w) => w.replace(/[*`]/g, '').length)))));
  const least = longestWord.map((n) => Math.min(n * 112 + 250, TEXT_WIDTH / 4));
  const amount = token.header.map((_, c) => rows.reduce((sum, r) => sum + r[c].text.length, 0));
  const spare = Math.max(0, TEXT_WIDTH - least.reduce((a, b) => a + b, 0));
  const total = amount.reduce((a, b) => a + b, 0);
  const raw = least.map((w, i) => w + (spare * amount[i]) / total);
  const scale = TEXT_WIDTH / raw.reduce((a, b) => a + b, 0);
  const widths = raw.map((w) => Math.floor(w * scale));
  widths[widths.length - 1] += TEXT_WIDTH - widths.reduce((a, b) => a + b, 0);
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'AEB8B2' };
  const align = { right: AlignmentType.RIGHT, center: AlignmentType.CENTER };
  return new Table({
    width: { size: TEXT_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: rows.map(
      (row, r) =>
        new TableRow({
          tableHeader: r === 0,
          cantSplit: true,
          children: row.map(
            (cell, c) =>
              new TableCell({
                width: { size: widths[c], type: WidthType.DXA },
                margins: { top: 70, bottom: 70, left: 110, right: 110 },
                shading: r === 0 ? { type: ShadingType.CLEAR, fill: 'E3F0E9', color: 'auto' } : undefined,
                children: [
                  new Paragraph({
                    alignment: align[token.align[c]],
                    children: runs(cell.tokens, { size: 19, ...(r === 0 ? { bold: true } : {}) })
                  })
                ]
              })
          )
        })
    )
  });
}

function picture(token) {
  const data = fs.readFileSync(path.resolve(SOURCE, token.href));
  const [w, h] = [data.readUInt32BE(16), data.readUInt32BE(20)]; // from the PNG header
  const scale = Math.min(640 / w, 790 / h, 0.5); // at most the text width, and one page high with its heading
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      keepNext: true,
      spacing: { before: 160, after: 80 },
      children: [
        new ImageRun({
          type: 'png',
          data,
          transformation: { width: Math.round(w * scale), height: Math.round(h * scale) },
          altText: { title: token.text, description: token.text, name: token.text }
        })
      ]
    }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [new TextRun({ text: token.text, italics: true, size: 19 })] })
  ];
}

const HEADINGS = [HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
let lists = 0;

function blocks(tokens, extra = {}) {
  return tokens.flatMap((t) => {
    switch (t.type) {
      case 'heading':
        return new Paragraph({ heading: HEADINGS[t.depth - 1], children: runs(t.tokens) });
      case 'paragraph':
        if (t.tokens.length === 1 && t.tokens[0].type === 'image') return picture(t.tokens[0]);
        return new Paragraph({ spacing: { after: 140 }, children: runs(t.tokens), ...extra });
      case 'blockquote':
        return blocks(t.tokens, {
          indent: { left: 360 },
          border: { left: { style: BorderStyle.SINGLE, size: 24, color: GREEN, space: 12 } }
        });
      case 'code':
        return t.text.split('\n').map(
          (text, i, all) =>
            new Paragraph({
              shading: { type: ShadingType.CLEAR, fill: 'F3F5F3', color: 'auto' },
              spacing: { after: i === all.length - 1 ? 180 : 0 },
              children: [new TextRun({ text, font: 'Courier New', size: 19 })]
            })
        );
      case 'table':
        return [table(t), new Paragraph({ spacing: { after: 120 }, children: [] })];
      case 'list':
        return list(t, 0);
      default:
        return [];
    }
  });
}

function list(token, level) {
  const instance = ++lists;
  return token.items.flatMap((item) =>
    item.tokens.flatMap((t) =>
      t.type === 'list'
        ? list(t, level + 1)
        : t.type === 'space'
          ? []
          : new Paragraph({
              numbering: { reference: token.ordered ? 'numbers' : 'bullets', level, instance },
              spacing: { after: 70 },
              children: runs(t.tokens)
            })
    )
  );
}

const levels = (format, text) =>
  [0, 1, 2].map((level) => ({
    level,
    format,
    text: text(level),
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 500 + level * 400, hanging: 300 } } }
  }));
const heading = (size, before, after, color = INK) => ({
  run: { font: FONT, size, bold: true, color },
  paragraph: { spacing: { before, after }, keepNext: true }
});

/** A chapter with a very wide table goes on landscape pages. */
function sections(tokens) {
  const chapters = [[]];
  for (const t of tokens) {
    if (t.type === 'heading' && t.depth === 2 && chapters.at(-1).some((x) => x.type === 'heading' && x.depth === 2)) chapters.push([]);
    chapters.at(-1).push(t);
  }
  return chapters.reduce((all, chapter) => {
    const wide = chapter.some(isWide);
    if (all.at(-1)?.wide === wide) all.at(-1).tokens.push(...chapter);
    else all.push({ wide, tokens: chapter });
    return all;
  }, []);
}

async function writeDocument(file) {
  const tokens = marked.lexer(fs.readFileSync(path.join(SOURCE, file), 'utf8'));
  const title = decode(tokens.find((t) => t.type === 'heading').text);
  const document = new Document({
    title,
    creator: 'Samarth',
    description: 'ProctorX, Case Study 10',
    styles: {
      default: {
        document: { run: { font: FONT, size: 22, color: INK }, paragraph: { spacing: { line: 276 } } },
        title: heading(44, 0, 160, GREEN),
        heading1: heading(30, 360, 140, GREEN),
        heading2: heading(25, 280, 110),
        heading3: heading(22, 220, 90)
      }
    },
    numbering: {
      config: [
        { reference: 'bullets', levels: levels(LevelFormat.BULLET, (l) => ['•', '–', '•'][l]) },
        { reference: 'numbers', levels: levels(LevelFormat.DECIMAL, (l) => `%${l + 1}.`) }
      ]
    },
    sections: sections(tokens).map(({ wide, tokens }) => ({
      properties: {
        page: {
          size: {
            width: PAGE.width,
            height: PAGE.height,
            orientation: wide ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
          },
          margin: { top: PAGE.margin, bottom: PAGE.margin, left: PAGE.margin, right: PAGE.margin }
        }
      },
      footers: {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ size: 17, children: [`ProctorX: ${title}, page `, PageNumber.CURRENT, ' of ', PageNumber.TOTAL_PAGES] })]
            })
          ]
        })
      },
      children: blocks(tokens)
    }))
  });
  fs.writeFileSync(path.join(OUT, file.replace('.md', '.docx')), await Packer.toBuffer(document));
}

await drawFlowcharts();
for (const file of fs.readdirSync(SOURCE).filter((f) => f.endsWith('.md')).sort()) await writeDocument(file);
