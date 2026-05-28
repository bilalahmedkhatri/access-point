export interface StoredNotification {
  type: "deposit" | "withdrawal";
  referenceId: number;
  notificationId: number;
  amount: number;
  userName: string;
  shownAt: number;
}

const STORAGE_KEY = "admin_shown_notifications";

export function getShownNotifications(): StoredNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as StoredNotification[];
  } catch {
    return [];
  }
}

export function addShownNotification(n: StoredNotification): void {
  const list = getShownNotifications();
  const exists = list.some(
    (x) => x.type === n.type && x.referenceId === n.referenceId
  );
  if (!exists) {
    list.push(n);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  }
}

export function removeShownNotification(type: "deposit" | "withdrawal", referenceId: number): void {
  const list = getShownNotifications().filter(
    (x) => !(x.type === type && x.referenceId === referenceId)
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export function removeShownNotificationsByType(type: "deposit" | "withdrawal", ids: number[]): void {
  const idSet = new Set(ids);
  const list = getShownNotifications().filter(
    (x) => !(x.type === type && idSet.has(x.referenceId))
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
}

export function clearAllShownNotifications(): void {
  localStorage.removeItem(STORAGE_KEY);
}
