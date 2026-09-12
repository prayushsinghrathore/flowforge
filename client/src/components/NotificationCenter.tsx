import { Bell, CheckCheck, LoaderCircle, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useIdentity } from "@/contexts/IdentityContext";
import { operationsApi, type Notification, type NotificationPreferences } from "@/features/operations/operationsApi";

function time(value: string) { return new Date(value).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }

export function NotificationCenter() {
  const { activeWorkspace } = useIdentity();
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences>();
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const load = useCallback(async () => {
    if (!activeWorkspace) return;
    setLoading(true); setError(undefined);
    try { const [result, preferenceResult] = await Promise.all([operationsApi.notifications(activeWorkspace.id), operationsApi.notificationPreferences(activeWorkspace.id)]); setNotifications(result.notifications); setUnreadCount(result.unreadCount); setPreferences(preferenceResult.preferences); } catch (cause) { setError(cause instanceof Error ? cause.message : "Notifications could not be loaded"); } finally { setLoading(false); }
  }, [activeWorkspace?.id]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setOpen(false); setNotifications([]); setUnreadCount(0); setPreferences(undefined); }, [activeWorkspace?.id]);
  useEffect(() => {
    if (!activeWorkspace) return;
    const stream = operationsApi.notificationStream(activeWorkspace.id);
    const onNotification = (event: Event) => { try { const notification = JSON.parse((event as MessageEvent<string>).data) as Notification; setNotifications(current => current.some(item => item.id === notification.id) ? current : [notification, ...current]); setUnreadCount(current => current + 1); } catch { void load(); } };
    stream.addEventListener("notification", onNotification);
    stream.onerror = () => { void load(); };
    const refresh = window.setInterval(() => void load(), 30000);
    return () => { window.clearInterval(refresh); stream.removeEventListener("notification", onNotification); stream.close(); };
  }, [activeWorkspace?.id, load]);
  const markRead = async (notification: Notification) => { if (!activeWorkspace || notification.readAt) return; await operationsApi.markNotificationRead(activeWorkspace.id, notification.id); setNotifications(current => current.map(item => item.id === notification.id ? { ...item, readAt: new Date().toISOString() } : item)); setUnreadCount(current => Math.max(0, current - 1)); };
  const dismiss = async (notification: Notification) => { if (!activeWorkspace) return; await operationsApi.dismissNotification(activeWorkspace.id, notification.id); setNotifications(current => current.filter(item => item.id !== notification.id)); if (!notification.readAt) setUnreadCount(current => Math.max(0, current - 1)); };
  const markAllRead = async () => { if (!activeWorkspace) return; await operationsApi.markAllNotificationsRead(activeWorkspace.id); setNotifications(current => current.map(item => item.readAt ? item : { ...item, readAt: new Date().toISOString() })); setUnreadCount(0); };
  const updatePreference = async (key: keyof NotificationPreferences, value: boolean) => { if (!activeWorkspace || !preferences) return; try { const result = await operationsApi.updateNotificationPreferences(activeWorkspace.id, { [key]: value }); setPreferences(result.preferences); } catch (cause) { setError(cause instanceof Error ? cause.message : "Notification preferences could not be saved"); } };
  return <div className="notification-center"><button type="button" className="notification-trigger" onClick={() => setOpen(current => !current)} aria-expanded={open} aria-controls="flowforge-notifications" title="In-product notifications"><Bell size={15} />{unreadCount > 0 && <b>{unreadCount > 9 ? "9+" : unreadCount}</b>}</button>{open && <section className="notification-panel" id="flowforge-notifications" aria-label="In-product notifications"><header><div><p>OPERATIONS SIGNALS</p><h2>Notifications</h2></div><div><button type="button" onClick={() => void markAllRead()} disabled={!unreadCount || loading} title="Mark all as read"><CheckCheck size={15} /></button><button type="button" onClick={() => setOpen(false)} title="Close notifications"><X size={15} /></button></div></header>{loading ? <p className="operations-empty"><LoaderCircle className="is-spinning" size={16} /> Loading current signals…</p> : error ? <p className="operations-error">{error}</p> : <><div className="notification-preferences"><label><input type="checkbox" checked={preferences?.inProductEnabled ?? true} onChange={event => void updatePreference("inProductEnabled", event.target.checked)} /> In-product alerts</label><label><input type="checkbox" checked={preferences?.executionFailureEnabled ?? true} disabled={!preferences?.inProductEnabled} onChange={event => void updatePreference("executionFailureEnabled", event.target.checked)} /> Dry-run failures</label><label><input type="checkbox" checked={preferences?.collaborationEnabled ?? true} disabled={!preferences?.inProductEnabled} onChange={event => void updatePreference("collaborationEnabled", event.target.checked)} /> Collaboration updates</label></div>{notifications.length === 0 ? <p className="operations-empty">No in-product notifications in this workspace.</p> : <div className="notification-list">{notifications.map(notification => <article className={`notification-item ${notification.readAt ? "is-read" : "is-unread"}`} key={notification.id}><button type="button" className="notification-copy" onClick={() => void markRead(notification)}><strong>{notification.title}</strong>{notification.body && <span>{notification.body}</span>}<time dateTime={notification.createdAt}>{time(notification.createdAt)}</time></button><button type="button" className="notification-dismiss" onClick={() => void dismiss(notification)} title="Dismiss notification"><Trash2 size={13} /></button></article>)}</div>}</>}</section>}</div>;
}
