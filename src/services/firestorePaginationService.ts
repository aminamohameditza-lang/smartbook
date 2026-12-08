import { getFirebaseDb, collection, query, orderBy, limit, startAfter, getDocs, where } from '../firebase';
import type { QueryConstraint, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { User, Product, Order } from '../types/erp';

export interface PaginatedResult<T> {
  items: T[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

/**
 * Fetch paginated staff members using Firestore cursor-based pagination
 */
export async function fetchPaginatedStaff(
  businessId: string = 'biz-default',
  pageSize: number = 8,
  lastVisibleDoc?: QueryDocumentSnapshot<DocumentData> | null,
  branchIdFilter?: string
): Promise<PaginatedResult<User>> {
  try {
    const usersCol = collection(getFirebaseDb(), 'users');
    const constraints: QueryConstraint[] = [];

    if (businessId && businessId !== 'biz-default') {
      constraints.push(where('businessId', '==', businessId));
    }

    if (branchIdFilter && branchIdFilter !== 'all') {
      constraints.push(where('branchId', '==', branchIdFilter));
    }

    constraints.push(orderBy('createdAt', 'desc'));

    if (lastVisibleDoc) {
      constraints.push(startAfter(lastVisibleDoc));
    }

    constraints.push(limit(pageSize + 1));

    const q = query(usersCol, ...constraints);
    const snapshot = await getDocs(q);
    const docs = snapshot.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const items = pageDocs.map(d => ({ id: d.id, ...d.data() } as User));
    const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;

    return {
      items,
      lastDoc,
      hasMore
    };
  } catch (err) {
    console.warn('[FirestorePagination] fetchPaginatedStaff fallback:', err);
    return { items: [], lastDoc: null, hasMore: false };
  }
}

/**
 * Fetch paginated products using Firestore cursor-based pagination
 */
export async function fetchPaginatedProducts(
  businessId: string = 'biz-default',
  pageSize: number = 8,
  lastVisibleDoc?: QueryDocumentSnapshot<DocumentData> | null,
  categoryIdFilter?: string,
  branchIdFilter?: string
): Promise<PaginatedResult<Product>> {
  try {
    const productsCol = collection(getFirebaseDb(), 'businesses', businessId, 'products');
    const constraints: QueryConstraint[] = [];

    if (categoryIdFilter) {
      constraints.push(where('categoryId', '==', categoryIdFilter));
    }

    if (branchIdFilter && branchIdFilter !== 'all') {
      constraints.push(where('branchId', '==', branchIdFilter));
    }

    constraints.push(orderBy('name', 'asc'));

    if (lastVisibleDoc) {
      constraints.push(startAfter(lastVisibleDoc));
    }

    constraints.push(limit(pageSize + 1));

    const q = query(productsCol, ...constraints);
    const snapshot = await getDocs(q);
    const docs = snapshot.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const items = pageDocs.map(d => ({ id: d.id, ...d.data() } as Product));
    const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;

    return {
      items,
      lastDoc,
      hasMore
    };
  } catch (err) {
    console.warn('[FirestorePagination] fetchPaginatedProducts fallback:', err);
    return { items: [], lastDoc: null, hasMore: false };
  }
}

/**
 * Fetch paginated orders using Firestore cursor-based pagination
 */
export async function fetchPaginatedOrders(
  businessId: string = 'biz-default',
  pageSize: number = 8,
  lastVisibleDoc?: QueryDocumentSnapshot<DocumentData> | null,
  statusFilter?: string,
  branchIdFilter?: string
): Promise<PaginatedResult<Order>> {
  try {
    const ordersCol = collection(getFirebaseDb(), 'businesses', businessId, 'orders');
    const constraints: QueryConstraint[] = [];

    if (statusFilter) {
      constraints.push(where('status', '==', statusFilter));
    }

    if (branchIdFilter && branchIdFilter !== 'all') {
      constraints.push(where('branchId', '==', branchIdFilter));
    }

    constraints.push(orderBy('createdAt', 'desc'));

    if (lastVisibleDoc) {
      constraints.push(startAfter(lastVisibleDoc));
    }

    constraints.push(limit(pageSize + 1));

    const q = query(ordersCol, ...constraints);
    const snapshot = await getDocs(q);
    const docs = snapshot.docs;
    const hasMore = docs.length > pageSize;
    const pageDocs = hasMore ? docs.slice(0, pageSize) : docs;
    const items = pageDocs.map(d => ({ id: d.id, ...d.data() } as Order));
    const lastDoc = pageDocs.length > 0 ? pageDocs[pageDocs.length - 1] : null;

    return {
      items,
      lastDoc,
      hasMore
    };
  } catch (err) {
    console.warn('[FirestorePagination] fetchPaginatedOrders fallback:', err);
    return { items: [], lastDoc: null, hasMore: false };
  }
}
