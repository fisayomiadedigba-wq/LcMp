import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type QueryConstraint,
  type Unsubscribe,
} from "firebase/firestore";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  verifyBeforeUpdateEmail,
  type User,
} from "firebase/auth";
import { getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { auth, db, firebaseEnabled, storage } from "../firebase-config.js";

export type Role = "customer" | "seller" | "admin";
export type CollectionName =
  | "products"
  | "orders"
  | "orderSecrets"
  | "vendors"
  | "refunds"
  | "promotions"
  | "categories"
  | "walletTransactions"
  | "users"
  | "favorites"
  | "reviews"
  | "messages"
  | "savedItems"
  | "notifications";

export type UserData = {
  email: string;
  role: Role;
  displayName?: string;
  sellerName?: string;
  phone?: string;
  bankName?: string;
  accountNumber?: string;
  storeBannerUrl?: string;
  studentId?: string;
  school?: string;
  studentVerified?: boolean;
  verificationStatus?: "not_submitted" | "pending" | "approved" | "rejected";
  rejectionReason?: string;
  createdAt?: any;
};

export function isFirebaseSignedIn(): boolean {
  return Boolean(firebaseEnabled && auth?.currentUser);
}

export async function signIn(email: string, password: string) {
  if (!auth) return null;
  return signInWithEmailAndPassword(auth, email, password);
}

export async function register(email: string, password: string, role: Role) {
  if (!auth || !db) return null;
  const credential = await createUserWithEmailAndPassword(auth, email, password);
  await setDoc(doc(db, "users", credential.user.uid), {
    email,
    role,
    ...(role === "seller"
      ? {
          verificationStatus: "not_submitted",
          sellerName: email.split("@")[0],
        }
      : {}),
    createdAt: serverTimestamp(),
  });
  return credential;
}

export async function getUserRole(user: User): Promise<Role> {
  if (!db) return "customer";
  try {
    const snapshot = await getDoc(doc(db, "users", user.uid));
    const role = snapshot.data()?.role;
    return role === "admin" || role === "seller" ? role : "customer";
  } catch (error) {
    console.warn("Unable to read user role, defaulting to customer:", error);
    return "customer";
  }
}

export async function getUserData(user: User): Promise<UserData | null> {
  if (!db) return null;
  try {
    const snapshot = await getDoc(doc(db, "users", user.uid));
    if (snapshot.exists()) {
      return snapshot.data() as UserData;
    }
    return null;
  } catch (error) {
    console.warn("Error fetching user data:", error);
    return null;
  }
}

export async function updateUserData(uid: string, data: Partial<UserData>) {
  if (!db) return;
  try {
    await setDoc(
      doc(db, "users", uid),
      {
        ...data,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (error) {
    console.error("Error updating user data:", error);
    throw error;
  }
}

export async function logOut() {
  if (auth) await signOut(auth);
}

export async function changeAccountEmail(
  newEmail: string,
): Promise<{ verificationSent: boolean }> {
  if (!auth?.currentUser) {
    return { verificationSent: false };
  }
  try {
    await verifyBeforeUpdateEmail(auth.currentUser, newEmail);
    return { verificationSent: true };
  } catch (error: any) {
    if (error?.code === "auth/requires-recent-login") {
      throw new Error("For security, please sign out and sign back in before changing your email.");
    }
    if (error?.code === "auth/email-already-in-use") {
      throw new Error("That email address is already in use by another account.");
    }
    if (error?.code === "auth/invalid-email") {
      throw new Error("Please enter a valid email address.");
    }
    throw error;
  }
}

export async function resetPassword(email: string) {
  if (!auth) return null;
  try {
    await sendPasswordResetEmail(auth, email);
    return true;
  } catch (error) {
    console.error("Error sending password reset email:", error);
    throw error;
  }
}

export function watchAuth(callback: (user: User | null) => void): Unsubscribe {
  return auth ? onAuthStateChanged(auth, callback) : () => undefined;
}

function getCreatedAtMillis(item: Record<string, any>): number {
  const value = item.createdAt;
  if (!value) return 0;
  if (typeof value?.toMillis === "function") return value.toMillis();
  if (typeof value?.seconds === "number") return value.seconds * 1000;
  if (typeof value === "number") return value;
  const parsed = Date.parse(String(value));
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function subscribeToCollection<T extends { id: string }>(
  name: CollectionName,
  callback: (items: T[]) => void,
  constraints: QueryConstraint[] = [],
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!db) return () => undefined;
  const ref =
    constraints.length > 0
      ? query(collection(db, name), ...constraints)
      : collection(db, name);
  return onSnapshot(
    ref,
    (snapshot) => {
      const items = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as T);
      items.sort((a, b) => getCreatedAtMillis(b) - getCreatedAtMillis(a));
      callback(items);
    },
    (error) => {
      console.warn(`Firestore listener error on "${name}":`, error.message);
      onError?.(error);
    },
  );
}

export function subscribeToUserMessages<T extends { id: string }>(
  keys: string[],
  callback: (items: T[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!db) return () => undefined;
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  if (uniqueKeys.length === 0) {
    callback([]);
    return () => undefined;
  }

  const buckets = new Map<string, T[]>();
  const emit = () => {
    const merged = new Map<string, T>();
    for (const list of buckets.values()) {
      for (const item of list) {
        merged.set(item.id, item);
      }
    }
    const sorted = Array.from(merged.values()).sort(
      (a, b) => getCreatedAtMillis(b) - getCreatedAtMillis(a),
    );
    callback(sorted);
  };

  const unsubscribers: Unsubscribe[] = [];
  for (const key of uniqueKeys) {
    for (const field of ["from", "to"] as const) {
      const bucketKey = `${field}:${key}`;
      unsubscribers.push(
        subscribeToCollection<T>(
          "messages",
          (items) => {
            buckets.set(bucketKey, items);
            emit();
          },
          [where(field, "==", key)],
          onError,
        ),
      );
    }
  }

  return () => unsubscribers.forEach((off) => off());
}

export { where };

function stripUndefinedFields<T extends Record<string, any>>(data: T): DocumentData {
  return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
}

export async function createRecord(
  name: CollectionName,
  value: DocumentData,
  customId?: string,
) {
  if (!db) return null;
  try {
    const payload = {
      ...stripUndefinedFields(value),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (customId) {
      await setDoc(doc(db, name, customId), payload);
      return { id: customId };
    }
    return addDoc(collection(db, name), payload);
  } catch (error) {
    console.error(`Error creating record in ${name}:`, error);
    throw error;
  }
}

export async function saveEscrowPin(
  orderId: string,
  customerUid: string,
  sellerId: string,
  pin: string,
): Promise<void> {
  const response = await fetch("/api/escrow/pin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, customerUid, sellerId, pin }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || "Failed to store escrow delivery PIN");
  }
  if (db && isFirebaseSignedIn()) {
    await createRecord(
      "orderSecrets",
      {
        orderId,
        customerUid,
        sellerId,
        deliveryPin: pin,
      },
      orderId,
    ).catch((err) => {
      console.warn("Unable to mirror orderSecret in Firestore:", err);
    });
  }
}

export async function getEscrowPin(orderId: string, customerUid: string): Promise<string | null> {
  try {
    const response = await fetch(
      `/api/escrow/pin/${encodeURIComponent(orderId)}?customerUid=${encodeURIComponent(customerUid)}`,
    );
    if (response.ok) {
      const data = await response.json();
      if (data?.pin) return String(data.pin);
    }
  } catch (error) {
    console.warn("Server PIN lookup failed:", error);
  }
  if (db && isFirebaseSignedIn()) {
    try {
      const snap = await getDoc(doc(db, "orderSecrets", orderId));
      if (snap.exists() && snap.data()?.customerUid === customerUid) {
        return String(snap.data()?.deliveryPin || "");
      }
    } catch (error) {
      console.warn("Firestore orderSecret lookup failed:", error);
    }
  }
  return null;
}

export async function verifyEscrowPin(
  orderId: string,
  pin: string,
): Promise<{ valid: boolean; error?: string }> {
  const response = await fetch("/api/escrow/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId, pin }),
  });
  const data = await response.json().catch(() => ({ valid: false, error: "Verification failed" }));
  return { valid: Boolean(response.ok && data?.valid), error: data?.error };
}

export async function updateRecord(name: CollectionName, id: string, value: DocumentData) {
  if (!db) return;
  try {
    await updateDoc(doc(db, name, id), {
      ...stripUndefinedFields(value),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    console.error(`Error updating record ${id} in ${name}:`, error);
    throw error;
  }
}

export async function deleteRecord(name: CollectionName, id: string) {
  if (!db) return;
  try {
    await deleteDoc(doc(db, name, id));
  } catch (error) {
    console.error(`Error deleting record ${id} from ${name}:`, error);
    throw error;
  }
}

async function compressImageToDataUrl(file: File, maxDimension = 720, quality = 0.72): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(typeof reader.result === "string" ? reader.result : null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => resolve(null);
      img.src = String(reader.result || "");
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

export async function uploadMedia(file: File, folder: string): Promise<string | null> {
  const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (cloudName && uploadPreset) {
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", uploadPreset);
      formData.append("folder", folder);

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        {
          method: "POST",
          body: formData,
        },
      );

      const data = await response.json();
      if (data.secure_url) {
        return data.secure_url;
      }
      console.warn("Cloudinary upload did not return secure_url:", data);
    } catch (error) {
      console.warn("Cloudinary upload failed, trying fallback:", error);
    }
  }

  if (storage && auth?.currentUser) {
    try {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
      await uploadBytes(storageRef, file, { contentType: file.type || "image/jpeg" });
      return await getDownloadURL(storageRef);
    } catch (error) {
      console.warn("Firebase Storage upload failed, falling back to compressed image:", error);
    }
  }

  return compressImageToDataUrl(file);
}

export function sanitizeInput(input: string): string {
  return input.trim().replace(/[<>]/g, "");
}

export function validateEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export function validatePhone(phone: string): boolean {
  const phoneRegex = /^\+?[0-9]{10,15}$/;
  return phoneRegex.test(phone.replace(/\s/g, ""));
}

export { firebaseEnabled };
