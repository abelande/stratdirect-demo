import { create } from 'zustand';
import type { Notification } from '../types';

interface NotificationStore {
  notifications: Notification[];
  unreadCount: number;

  addNotification: (notification: Notification) => void;
  loadNotifications: (notifications: Notification[]) => void;
  dismissNotification: (id: string) => void;
  dismissAll: () => void;
  markAllRead: () => void;
}

export const useNotificationStore = create<NotificationStore>((set) => ({
  notifications: [],
  unreadCount: 0,

  addNotification: (notification) =>
    set((state) => ({
      notifications: [notification, ...state.notifications].slice(0, 200),
      unreadCount: state.unreadCount + 1,
    })),

  loadNotifications: (notifications) =>
    set({
      notifications,
      unreadCount: notifications.filter((n) => !n.dismissed).length,
    }),

  dismissNotification: (id) =>
    set((state) => ({
      notifications: state.notifications.map((n) =>
        n.id === id ? { ...n, dismissed: true } : n
      ),
      unreadCount: Math.max(0, state.unreadCount - 1),
    })),

  dismissAll: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, dismissed: true })),
      unreadCount: 0,
    })),

  markAllRead: () => set({ unreadCount: 0 }),
}));
