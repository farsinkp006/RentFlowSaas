import { getAppUrl } from '@/lib/config/app-url';

export interface EsignRequestResult {
  esignRequestId: string;
  signingUrl: string;
  status: 'SENT' | 'SIGNED';
}

export interface IEsignProvider {
  providerName: string;
  sendForSignature(documentTitle: string, signerName: string, signerPhone: string): Promise<EsignRequestResult>;
}

/**
 * Provider-agnostic Aadhaar eSign / Digio / Leegality integration hook.
 */
export class MockEsignProvider implements IEsignProvider {
  providerName = 'MOCK_AADHAAR_ESIGN';

  async sendForSignature(
    _documentTitle: string,
    _signerName: string,
    _signerPhone: string
  ): Promise<EsignRequestResult> {
    const id = `esign_mock_${Date.now()}`;
    return {
      esignRequestId: id,
      signingUrl: `${getAppUrl()}/documents?esign=${id}`,
      status: 'SENT',
    };
  }
}

export const esignProvider: IEsignProvider = new MockEsignProvider();
