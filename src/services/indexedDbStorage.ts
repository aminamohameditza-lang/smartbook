/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ErpDatabase } from '../types/erp';
import { PRIMARY_DB_KEY } from './dbPersistenceClient';

const IDB_NAME = 'milemarket_erp_idb';
const IDB_VERSION = 1;
const STORE_NAME = 'app_state';

/**
 * Open or upgrade the IndexedDB database
 */
export function openIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        resolve(db);
      };

      request.onerror = (err) => {
        console.warn('IndexedDB failed to open:', err);
        resolve(null);
      };
    } catch (e) {
      console.warn('IndexedDB exception:', e);
      resolve(null);
    }
  });
}

/**
 * Persist the entire ERP Database state into IndexedDB
 */
export async function saveDatabaseToIndexedDB(data: ErpDatabase): Promise<boolean> {
  const db = await openIndexedDB();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const payload = {
        data,
        updatedAt: new Date().toISOString(),
        productsCount: data.products?.length || 0,
        ordersCount: data.orders?.length || 0,
        branchesCount: data.branches?.length || 0,
        staffCount: data.users?.length || 0
      };

      const putReq = store.put(payload, PRIMARY_DB_KEY);

      putReq.onsuccess = () => resolve(true);
      putReq.onerror = () => resolve(false);

      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch (err) {
      console.warn('Failed to save to IndexedDB:', err);
      resolve(false);
    }
  });
}

/**
 * Retrieve the cached ERP Database state from IndexedDB
 */
export async function loadDatabaseFromIndexedDB(): Promise<ErpDatabase | null> {
  const db = await openIndexedDB();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(PRIMARY_DB_KEY);

      getReq.onsuccess = () => {
        const res = getReq.result;
        if (res && res.data) {
          resolve(res.data);
        } else {
          resolve(null);
        }
      };

      getReq.onerror = () => resolve(null);

      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch (err) {
      console.warn('Failed to load from IndexedDB:', err);
      resolve(null);
    }
  });
}

/**
 * Quick inspection summary of IndexedDB cached records
 */
export async function getIndexedDBSummary(): Promise<{
  available: boolean;
  productsCount: number;
  ordersCount: number;
  branchesCount: number;
  staffCount: number;
  updatedAt: string | null;
}> {
  const db = await openIndexedDB();
  if (!db) {
    return {
      available: false,
      productsCount: 0,
      ordersCount: 0,
      branchesCount: 0,
      staffCount: 0,
      updatedAt: null
    };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(PRIMARY_DB_KEY);

      getReq.onsuccess = () => {
        const res = getReq.result;
        if (res && res.data) {
          resolve({
            available: true,
            productsCount: res.productsCount || res.data.products?.length || 0,
            ordersCount: res.ordersCount || res.data.orders?.length || 0,
            branchesCount: res.branchesCount || res.data.branches?.length || 0,
            staffCount: res.staffCount || res.data.users?.length || 0,
            updatedAt: res.updatedAt || null
          });
        } else {
          resolve({
            available: false,
            productsCount: 0,
            ordersCount: 0,
            branchesCount: 0,
            staffCount: 0,
            updatedAt: null
          });
        }
      };

      getReq.onerror = () =>
        resolve({
          available: false,
          productsCount: 0,
          ordersCount: 0,
          branchesCount: 0,
          staffCount: 0,
          updatedAt: null
        });

      tx.oncomplete = () => db.close();
      tx.onerror = () => {
        db.close();
        resolve({
          available: false,
          productsCount: 0,
          ordersCount: 0,
          branchesCount: 0,
          staffCount: 0,
          updatedAt: null
        });
      };
    } catch {
      resolve({
        available: false,
        productsCount: 0,
        ordersCount: 0,
        branchesCount: 0,
        staffCount: 0,
        updatedAt: null
      });
    }
  });
}
