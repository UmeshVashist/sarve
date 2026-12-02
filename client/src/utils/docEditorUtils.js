import mammoth from 'mammoth';
import { Document, Packer, Paragraph, TextRun, HeadingLevel } from 'docx';

/**
 * Check if file is a plain text (.txt) document
 */
export function isEditableTextFile(fileName) {
  const ext = (fileName || '').split('.').pop().toLowerCase();
  return ext === 'txt';
}

/**
 * Check if file is a Word (.doc / .docx) document
 */
export function isEditableWordFile(fileName) {
  const ext = (fileName || '').split('.').pop().toLowerCase();
  return ext === 'doc' || ext === 'docx';
}

/**
 * Check if file supports Live Document Editing (only TXT and Word files)
 */
export function isEditableDocument(fileName) {
  return isEditableTextFile(fileName) || isEditableWordFile(fileName);
}

/**
 * Escape HTML special characters for safe rendering
 */
function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Convert plain text lines to HTML paragraphs
 */
function plainTextToHtml(text) {
  const lines = String(text || '').split(/\r?\n/);
  if (lines.length === 0) return '<p><br></p>';
  return lines
    .map((line) => (line.trim() === '' ? '<p><br></p>' : `<p>${escapeHtml(line)}</p>`))
    .join('');
}

/**
 * Extract editable HTML from a Word (.docx or .doc) ArrayBuffer
 */
export async function extractWordToHtml(arrayBuffer, fileName = '') {
  const bytes = new Uint8Array(arrayBuffer);
  const isZipDocx = bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b; // 'PK'

  if (isZipDocx) {
    try {
      const result = await mammoth.convertToHtml({ arrayBuffer });
      const html = (result.value || '').trim();
      return html || '<p><br></p>';
    } catch (err) {
      console.warn('Mammoth DOCX parse fallback:', err);
    }
  }

  // Check for legacy binary OLE .doc (D0 CF 11 E0)
  const isLegacyOleDoc =
    bytes.length >= 4 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0;

  const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes);

  if (isLegacyOleDoc) {
    // Extract readable ASCII/Unicode text runs from legacy binary .doc
    const readable = decoded
      .replace(/[^\x20-\x7E\r\n\t\u0900-\u097F]/g, ' ')
      .replace(/\s{3,}/g, '\n')
      .trim();
    return plainTextToHtml(readable || `Editing ${fileName}`);
  }

  // If HTML-based .doc file, extract body content
  if (/<html|<body|<p|<div/i.test(decoded)) {
    const bodyMatch = decoded.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    return (bodyMatch ? bodyMatch[1] : decoded).trim() || '<p><br></p>';
  }

  return plainTextToHtml(decoded);
}

/**
 * Extract styled TextRuns recursively from an inline DOM node
 */
function extractRunsFromNode(node, style = {}) {
  if (!node) return [];

  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent || '';
    if (!text) return [];
    return [
      new TextRun({
        text,
        bold: Boolean(style.bold),
        italics: Boolean(style.italics),
        underline: style.underline ? {} : undefined,
        size: style.size || 24 // 12pt default (half-points)
      })
    ];
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return [];

  const tag = node.tagName.toLowerCase();
  if (tag === 'br') {
    return [new TextRun({ break: 1 })];
  }

  const nextStyle = { ...style };
  if (tag === 'b' || tag === 'strong') nextStyle.bold = true;
  if (tag === 'i' || tag === 'em') nextStyle.italics = true;
  if (tag === 'u') nextStyle.underline = true;

  const runs = [];
  node.childNodes.forEach((child) => {
    runs.push(...extractRunsFromNode(child, nextStyle));
  });
  return runs;
}

/**
 * Convert contentEditable DOM element into a valid .docx Blob
 */
export async function htmlElementToDocxBlob(containerEl) {
  const paragraphs = [];

  const pushBlock = (el, heading = undefined, bulletLevel = undefined) => {
    const runs = extractRunsFromNode(el);
    paragraphs.push(
      new Paragraph({
        heading,
        bullet: bulletLevel !== undefined ? { level: bulletLevel } : undefined,
        children: runs.length > 0 ? runs : [new TextRun('')]
      })
    );
  };

  const processNode = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = (node.textContent || '').trim();
      if (txt) {
        paragraphs.push(new Paragraph({ children: [new TextRun({ text: txt, size: 24 })] }));
      }
      return;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) return;

    const tag = node.tagName.toLowerCase();
    if (tag === 'h1') {
      pushBlock(node, HeadingLevel.HEADING_1);
    } else if (tag === 'h2') {
      pushBlock(node, HeadingLevel.HEADING_2);
    } else if (tag === 'h3') {
      pushBlock(node, HeadingLevel.HEADING_3);
    } else if (tag === 'ul' || tag === 'ol') {
      node.childNodes.forEach((li) => {
        if (li.nodeType === Node.ELEMENT_NODE && li.tagName.toLowerCase() === 'li') {
          pushBlock(li, undefined, 0);
        }
      });
    } else if (tag === 'p' || tag === 'div' || tag === 'blockquote' || tag === 'li') {
      // If div contains nested block elements, recurse; otherwise treat as paragraph
      const hasBlockChildren = Array.from(node.children).some((c) =>
        ['p', 'div', 'h1', 'h2', 'h3', 'ul', 'ol'].includes(c.tagName.toLowerCase())
      );
      if (hasBlockChildren) {
        node.childNodes.forEach(processNode);
      } else {
        pushBlock(node);
      }
    } else {
      pushBlock(node);
    }
  };

  if (containerEl) {
    containerEl.childNodes.forEach(processNode);
  }

  if (paragraphs.length === 0) {
    paragraphs.push(new Paragraph({ children: [new TextRun('')] }));
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children: paragraphs
      }
    ]
  });

  return Packer.toBlob(doc);
}

/**
 * Convert HTML string into a Word-compatible .doc Blob
 */
export function htmlToWordDocBlob(htmlContent, title = 'Document') {
  const fullHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; line-height: 1.5; }
</style>
</head>
<body>${htmlContent || '<p></p>'}</body>
</html>`;
  return new Blob(['\ufeff', fullHtml], { type: 'application/msword' });
}
