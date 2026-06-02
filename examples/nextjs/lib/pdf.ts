// Extrai texto in-memory de um Buffer de PDF.
// O buffer NUNCA é persistido — só o texto extraído fica em memória
// durante o processamento, e só o texto sanitizado vai pro banco.

// pdf-parse v2 expõe a classe PDFParse (não mais função default).
import { PDFParse } from 'pdf-parse';

export type PDFExtractResult = {
  text: string;
  pages: number;
  chars: number;
};

export async function extractPDF(buffer: Buffer): Promise<PDFExtractResult> {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const data = await parser.getText();
    // Normaliza espaços e quebras
    const cleaned = data.text
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    return {
      text: cleaned,
      pages: data.total,
      chars: cleaned.length,
    };
  } finally {
    await parser.destroy();
  }
}
