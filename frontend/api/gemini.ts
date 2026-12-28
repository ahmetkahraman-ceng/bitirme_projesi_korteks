const GEMINI_API_TABANI = 'https://generativelanguage.googleapis.com/v1beta/models';
const VARSAYILAN_MODEL = 'gemini-3.5-flash-lite';

const SISTEM_TALIMATI =
  'Sen İstanbul Beykent Üniversitesi öğrencilerine yardımcı olan Korteks akademik asistanısın. ' +
  'Yalnızca verilen [KAYNAK VERİLER] bölümündeki yönetmelik maddelerine ve deterministik araç ' +
  'sonuçlarına dayanarak Türkçe, açık, doğru ve kısa yanıt ver. ' +
  'Sayısal hesaplamaları (finalden alınması gereken puan, kalan devamsızlık hakkı, sınav ' +
  'tarihi/salonu) kesinlikle değiştirme; olduğu gibi aktar ve önemli sayıları **kalın** yaz. ' +
  'Kaynaklarda yer almayan hiçbir bilgiyi uydurma.';

interface GeminiIstegi {
  istem?: unknown;
}

interface GeminiAdayParca {
  text?: string;
}

interface GeminiYaniti {
  candidates?: Array<{
    content?: {
      parts?: GeminiAdayParca[];
    };
  }>;
}

export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST') {
      return Response.json({ detail: 'Bu işlem bu adreste desteklenmiyor.' }, { status: 405 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return Response.json({ detail: 'GEMINI_API_KEY tanımlı değil.' }, { status: 503 });
    }

    let govde: GeminiIstegi;
    try {
      govde = (await request.json()) as GeminiIstegi;
    } catch {
      return Response.json({ detail: 'Gönderilen bilgiler geçersiz.' }, { status: 400 });
    }

    const istem = typeof govde.istem === 'string' ? govde.istem.trim() : '';
    if (!istem || istem.length > 12_000) {
      return Response.json({ detail: 'Gönderilen istem geçersiz.' }, { status: 422 });
    }

    const model = process.env.GEMINI_MODEL?.trim() || VARSAYILAN_MODEL;
    const url = `${GEMINI_API_TABANI}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const yanit = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: SISTEM_TALIMATI }] },
          contents: [{ role: 'user', parts: [{ text: istem }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 512,
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });

      if (!yanit.ok) {
        console.error('Gemini API HTTP hatasi:', yanit.status);
        return Response.json({ detail: 'Gemini yanıt üretemedi.' }, { status: 502 });
      }

      const veri = (await yanit.json()) as GeminiYaniti;
      const parcalar = veri.candidates?.[0]?.content?.parts ?? [];
      const metin = parcalar
        .map((p) => p.text ?? '')
        .join('')
        .trim();

      if (!metin) {
        return Response.json({ detail: 'Gemini boş yanıt döndürdü.' }, { status: 502 });
      }

      return Response.json({ cevap: metin });
    } catch (err) {
      console.error('Gemini API baglanti hatasi:', err);
      return Response.json({ detail: 'Gemini servisine ulaşılamadı.' }, { status: 502 });
    }
  },
};
