import { apiRequest } from '../api';
import { auth } from '../firebase';
import { updateDealerSelfProfile } from '../services/firestoreData';
import type { DealerAccount, SavedDeliveryAddress } from '../types';
import { generateSafeId } from './formatters';

export async function saveDealerSavedAddresses(params: {
  dealer: DealerAccount;
  token?: string | null;
  nextAddresses: SavedDeliveryAddress[];
  alsoSetPrimaryAddress?: string;
}): Promise<DealerAccount> {
  const { dealer, token, nextAddresses, alsoSetPrimaryAddress } = params;
  const normalizedList = nextAddresses
    .slice(0, 15)
    .map((entry) => ({
      id: (entry.id || '').trim() || generateSafeId('ADDR'),
      label: (entry.label || '').trim().slice(0, 60) || 'Site Address',
      address: (entry.address || '').trim().slice(0, 300),
      addedAt: entry.addedAt || new Date().toISOString(),
    }))
    .filter((entry) => entry.address.length >= 3);

  let updatedFs: DealerAccount | null = null;
  if (auth.currentUser) {
    updatedFs = await updateDealerSelfProfile(dealer.uid, {
      savedAddresses: normalizedList,
      ...(alsoSetPrimaryAddress !== undefined
        ? { shippingAddress: alsoSetPrimaryAddress.trim().slice(0, 300) }
        : {}),
    }).catch(() => null);
  }

  const srvBody: Record<string, unknown> = {
    savedAddresses: normalizedList,
  };
  if (alsoSetPrimaryAddress !== undefined) {
    srvBody.companyName = dealer.companyName;
    srvBody.contactName = dealer.contactName;
    srvBody.phone = dealer.phone;
    srvBody.tradeLicenseId = dealer.tradeLicenseId;
    srvBody.shippingAddress = alsoSetPrimaryAddress.trim().slice(0, 300);
  }

  const srv = await apiRequest<{ dealer: DealerAccount }>('/api/dealer/me', token || null, {
    method: 'PATCH',
    body: JSON.stringify(srvBody),
  }).catch((err) => {
    if (!updatedFs) throw err;
    return null;
  });

  const finalDealer = updatedFs || srv?.dealer;
  if (!finalDealer) {
    throw new Error('Unable to save delivery address.');
  }
  return finalDealer;
}
