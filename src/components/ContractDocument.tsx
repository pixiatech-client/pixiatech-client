/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */


import { Pack, RenterDetails } from '@/lib/signature-types';
import { useI18n } from '@/lib/i18n';
import { getContractTemplate } from '@/lib/contract-templates';

interface ContractDocumentProps {
  pack: Pack;
  renter: RenterDetails;
  signatureDataUrl: string | null;
  isValidated: boolean;
  signedAt?: Date | string | null;
  companySignatureDataUrl?: string | null;
  projectMode?: 'vente' | 'location';
  rentalPeriod?: { from: Date | string; to: Date | string };
  rentalStartTime?: string | null;
  rentalEndTime?: string | null;
  productImage?: string | null;
  allPacks?: Pack[];
  saleContractTemplate?: string;
  rentalContractTemplate?: string;
  isPdfMode?: boolean;
}

export default function ContractDocument({
  pack,
  renter,
  signatureDataUrl,
  isValidated,
  signedAt,
  companySignatureDataUrl,
  projectMode = 'location',
  rentalPeriod,
  rentalStartTime,
  rentalEndTime,
  productImage,
  allPacks,
  saleContractTemplate,
  rentalContractTemplate,
  isPdfMode = false
}: ContractDocumentProps) {
  const { t, locale } = useI18n();
  const parsedSignedDate = signedAt ? new Date(signedAt) : new Date();
  const effectiveDate = Number.isNaN(parsedSignedDate.getTime()) ? new Date() : parsedSignedDate;
  const contractDate = effectiveDate.toLocaleDateString(locale === 'en' ? 'en-US' : 'fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const isVente = projectMode === 'vente';

  const formatRentalDate = (d: Date | string | undefined) => {
    if (!d) return '';
    const date = d instanceof Date ? d : new Date(d);
    return date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  };
  const rentalFrom = rentalPeriod?.from ? formatRentalDate(rentalPeriod.from) : '';
  const rentalTo = rentalPeriod?.to ? formatRentalDate(rentalPeriod.to) : '';
  const rentalPeriodStr = rentalFrom && rentalTo ? `${rentalFrom} – ${rentalTo}` : '';
  const rentalHours = (rentalStartTime || rentalEndTime) ? `${rentalStartTime || '08:00'}${t('signature.timeTo')}${rentalEndTime || '18:00'}` : '';

  const defaultText = getContractTemplate(projectMode, locale);

  const templateText = isVente
    ? (locale === 'fr' ? (saleContractTemplate || defaultText) : defaultText)
    : (locale === 'fr' ? (rentalContractTemplate || defaultText) : defaultText);

  const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const format2 = (n: number) =>
    round2(n).toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const fillTemplate = (text: string) => {
    return text
      .normalize('NFC')
      .replace(/\{\{renter\.company}}/g, renter.company || 'Client')
      .replace(/\{\{renter\.representative}}/g, renter.representative || t('signature.representativeDefault'))
      .replace(/\{\{renter\.address}}/g, renter.address || t('signature.addressNotProvided'))
      .replace(/\{\{renter\.postcode}}/g, renter.postcode || '75000')
      .replace(/\{\{renter\.city}}/g, renter.city || 'Paris')
      .replace(/\{\{renter\.email}}/g, renter.email || 'contact@client.com')
      .replace(/\{\{renter\.phone}}/g, renter.phone || t('signature.notSpecified'))
      .replace(/\{\{pack\.name}}/g, pack.name)
      .replace(/\{\{pack\.surface}}/g, pack.surface)
      .replace(/\{\{rentalPeriod}}/g, rentalPeriodStr)
      .replace(/\{\{rentalHours}}/g, rentalHours)
      .replace(/\{\{pack\.price}}/g, format2(pack.price))
      .replace(/\{\{pack\.deposit}}/g, format2(pack.deposit))
      .replace(/\{\{contractDate}}/g, contractDate)
      .replace(/\{\{taxLabel}}/g, 'TTC');
  };

  const fullContractText = fillTemplate(templateText);
  const article8Match = fullContractText.match(/\n(?=ARTICLE\s+8\b)/i);
  const page1Text =
    isPdfMode && !isVente && article8Match && typeof article8Match.index === 'number'
      ? fullContractText.slice(0, article8Match.index).trimEnd()
      : fullContractText;
  const rawPage2Text =
    isPdfMode && !isVente && article8Match && typeof article8Match.index === 'number'
      ? fullContractText.slice(article8Match.index).trimStart()
      : '';
  const page2Text = rawPage2Text
    ? rawPage2Text.replace(/\nFait à Saint-Ouen-sur-Seine[\s\S]*$/i, '').trimEnd()
    : '';

  const renderSignatureSection = () =>
    !isVente ? (
      <div className="mt-auto pt-6 border-t border-zinc-200 text-zinc-700 text-[11px] sm:text-xs">
        <p className="text-center text-zinc-500 mb-6 font-medium">
          {t('signature.contractDocSigned', { date: contractDate })}
        </p>

        <div className="grid grid-cols-2 gap-8 relative font-sans items-start">
          {/* PIXIATECH Signature (~6cm x 2cm — exclusively from Paramètres -> Signature & Compteur) */}
          <div className="flex flex-col items-center text-center">
            <span className="text-zinc-500 font-sans text-[10px] uppercase tracking-wider">
              {t('signature.forPixiatech')}
            </span>
            <strong className="text-zinc-900 mt-1 block font-heading">PIXIATECH (SASU)</strong>

            <div className="relative w-[72mm] max-w-full h-[28mm] my-3 flex items-center justify-center">
              {companySignatureDataUrl ? (
                <img
                  src={companySignatureDataUrl}
                  alt="Signature PIXIATECH"
                  className="w-full h-full object-contain mix-blend-multiply"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-[48mm] border-b border-zinc-400 mt-8" />
              )}
            </div>

            <div className="text-[9px] text-zinc-500 leading-tight">
              PIXIATECH SASU <br />
              5 Rue La Fontaine <br />
              93400 Saint-Ouen-sur-Seine <br />
              RCS Bobigny 993 747 161
            </div>
          </div>

          {/* Client Signature (~6cm x 2cm, no grey box, no pending text) */}
          <div className="flex flex-col items-center text-center">
            <span className="text-zinc-500 font-sans text-[10px] uppercase tracking-wider">
              {t('signature.theClient')}
            </span>

            <div className="relative w-[60mm] max-w-full h-[20mm] my-3 flex items-center justify-center">
              {signatureDataUrl ? (
                <img
                  src={signatureDataUrl}
                  alt={t('signature.clientSignatureAlt')}
                  className="w-full h-full object-contain mix-blend-multiply"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-[48mm] border-b border-zinc-400 mt-8" />
              )}
            </div>

            <strong className="text-zinc-900 block">{renter.company || 'Client'}</strong>
            <div className="text-[9px] text-zinc-500 leading-tight mt-0.5">
              {renter.representative || t('signature.representativeDefault')} <br />
              <span className="underline text-zinc-500">{renter.email || 'contact@client.com'}</span> <br />
              {(isValidated || Boolean(signatureDataUrl)) && (
                <span className="text-blue-600 font-semibold">{t('signature.signedElectronically')}</span>
              )}
            </div>
          </div>
        </div>

        <div className="mt-6 border-t border-zinc-200 pt-3 text-center">
          <span className="text-[9px] text-zinc-500 tracking-wider inline-flex items-center gap-1.5 bg-zinc-50 border border-zinc-200 px-3 py-1 rounded-full uppercase">
            <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full inline-block" />
            {t('signature.certifiedSecure')}
          </span>
        </div>
      </div>
    ) : (
      <div className="mt-auto pt-4 border-t border-zinc-200 text-center text-[10px] text-zinc-500">
        {t('signature.contractAccepted')}
      </div>
    );

  return (
    <div className="w-full flex flex-col">
      <div
        className={isPdfMode
          ? "w-full text-xs sm:text-sm text-zinc-700 leading-relaxed flex flex-col gap-6"
          : "w-full max-h-[500px] overflow-y-auto border border-zinc-200 rounded-xl bg-zinc-50/40 p-4 sm:p-6 text-xs sm:text-sm text-zinc-700 leading-relaxed custom-scrollbar shadow-inner"
        }
        id={isPdfMode ? undefined : "document-scroll-viewport"}
      >
        <div className={isPdfMode
          ? "contract-pdf-page w-[210mm] min-h-[297mm] mx-auto bg-white font-sans text-zinc-800 px-[16mm] py-[14mm] flex flex-col shadow-xl"
          : "max-w-2xl mx-auto bg-white border border-zinc-200/80 p-6 sm:p-10 rounded-lg font-sans shadow-md text-zinc-800"
        }>
          <div className="text-center mb-5 border-b border-zinc-100 pb-4">
            <h1 className="text-sm sm:text-base font-bold text-zinc-900 tracking-tight font-heading uppercase leading-snug">
              {t('signature.contractDocTitle')}
            </h1>
            <p className="text-[10px] text-zinc-400 mt-1.5 tracking-widest uppercase">
              {t('signature.contractDocSubtitle')}
            </p>
          </div>

          <div className="text-[11px] text-zinc-700 leading-[1.48] whitespace-pre-wrap font-sans flex-1">
            {page1Text}
          </div>

          {!page2Text && renderSignatureSection()}
        </div>

        {page2Text && (
          <div className="contract-pdf-page w-[210mm] min-h-[297mm] mx-auto bg-white font-sans text-zinc-800 px-[16mm] py-[14mm] flex flex-col shadow-xl">
            <div className="text-[11px] text-zinc-700 leading-[1.48] whitespace-pre-wrap font-sans">
              {page2Text}
            </div>
            {renderSignatureSection()}
          </div>
        )}
      </div>
    </div>
  );
}
