import type { LetterApplication } from '../types/lantera';
import { getGoogleDriveAccessToken } from './firebase';
import { generateMergedArchivePdf } from './pdfGenerator';

async function findOrCreateFolder(
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> {
  const safeName = folderName.replace(/'/g, "\\'");
  const qParts = [
    `mimeType = 'application/vnd.google-apps.folder'`,
    `name = '${safeName}'`,
    `trashed = false`,
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      qParts.join(' and ')
    )}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (searchRes.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!searchRes.ok) {
    throw new Error('Gagal memeriksa folder Google Drive.');
  }
  const searchData = (await searchRes.json()) as { files?: { id: string }[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) {
    throw new Error('Gagal membuat folder arsip di Google Drive.');
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function archiveMergedPdfToGoogleDrive(
  app: LetterApplication
): Promise<{ fileId: string; webViewLink: string; fileName: string }> {
  const accessToken = getGoogleDriveAccessToken();
  if (!accessToken) {
    throw new Error(
      'Google Drive belum terhubung di sesi ini. Silakan masuk dengan Google terlebih dahulu agar arsip PDF dapat diunggah otomatis.'
    );
  }

  const pdfBytes = await generateMergedArchivePdf(app);
  const year = String(new Date(app.createdAt).getFullYear() || new Date().getFullYear());
  const rootFolderId = await findOrCreateFolder(accessToken, 'LANTERA Kelurahan Mekarsari');
  const yearFolderId = await findOrCreateFolder(accessToken, year, rootFolderId);
  const codeFolderId = await findOrCreateFolder(accessToken, app.letterCode, yearFolderId);

  const safeApplicant = app.applicantName.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().replace(/\s+/g, '_');
  const fileName = `${app.letterCode}_${app.ticketNumber}_${safeApplicant}.pdf`;

  const metadata = {
    name: fileName,
    mimeType: 'application/pdf',
    parents: [codeFolderId],
    description: `Arsip gabungan LANTERA Kelurahan Mekarsari — ${app.letterTitle} (${app.ticketNumber})`,
  };

  const boundary = 'lantera_pdf_boundary_' + Date.now();
  const encoder = new TextEncoder();
  const metaPart = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadata
    )}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`
  );
  const endPart = encoder.encode(`\r\n--${boundary}--`);

  const combinedBody = new Uint8Array(metaPart.byteLength + pdfBytes.byteLength + endPart.byteLength);
  combinedBody.set(metaPart, 0);
  combinedBody.set(pdfBytes, metaPart.byteLength);
  combinedBody.set(endPart, metaPart.byteLength + pdfBytes.byteLength);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: combinedBody,
    }
  );
  if (uploadRes.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Gagal mengunggah PDF ke Google Drive: ${errText.slice(0, 120)}`);
  }
  const uploaded = (await uploadRes.json()) as { id: string; webViewLink?: string };
  return {
    fileId: uploaded.id,
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`,
    fileName,
  };
}
