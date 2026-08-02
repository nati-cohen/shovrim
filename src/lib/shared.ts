export const API_URL = "https://script.google.com/macros/s/AKfycbxfp6UGPuMXxHI5nz8Z65Fpq2n6bIXZU5JQyr3s3G9WJ-kVNbMrFLFGCPCQ4wi9C4l_/exec";

export type LendingStatus = 'Lent' | 'Returned';
export type VoucherStatus = 'Active' | 'Used';

export interface LoanItem {
  id: string;
  itemName: string;
  person: string;
  phone?: string;
  date: string;
  status: LendingStatus;
}

export interface VoucherItem {
  id: string;
  name: string;
  expiry: string;
  balance: string;
  link: string;
  status: VoucherStatus;
  code?: string;
  stores?: string;
}

export const apiCall = async (payload: any) => {
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify(payload)
    });
    
    const text = await res.text();
    
    try {
      return JSON.parse(text);
    } catch (e) {
      console.error("Failed to parse JSON response:", text);
      return { success: false, error: 'השרת החזיר תשובה לא תקינה (ייתכן שגיאת הרשאות או חיבור).' };
    }
  } catch (error: any) {
    console.error("Network or fetch error:", error);
    return { success: false, error: 'שגיאת תקשורת מול השרת' };
  }
};

export const parseGoogleDate = (dateString: string | Date | undefined) => {
  if (!dateString) return null;
  const cleaned = typeof dateString === 'string' ? dateString.replace(/\s*\(.*\)\s*$/, '') : dateString;
  const d = new Date(cleaned);
  return isNaN(d.getTime()) ? null : d;
};

export const formatDateForDisplay = (dateString: string) => {
  const d = parseGoogleDate(dateString);
  if (!d) return dateString || '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = String(d.getFullYear()).slice(-2);
  return `${day}.${month}.${year}`;
};

export const formatDateForInput = (dateString: string | Date | undefined) => {
  const d = parseGoogleDate(dateString);
  if (!d) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const getTimeAgo = (dateString: string) => {
  const d = parseGoogleDate(dateString);
  if (!d) return null;
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  
  const diffTime = Math.abs(today.getTime() - d.getTime());
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  if (diffDays === 0) return 'היום';
  if (diffDays === 1) return 'אתמול';
  return `לפני ${diffDays} ימים`;
};

export const getDaysToExpiry = (dateString: string) => {
  const d = parseGoogleDate(dateString);
  if (!d) return null;
  
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  
  const diffTime = d.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};
