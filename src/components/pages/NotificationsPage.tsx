import React, { useState, useMemo } from 'react';
import { useErp } from '../../context/ErpContext';
import {
  Bell,
  CheckCircle,
  AlertTriangle,
  Info,
  AlertCircle,
  Check,
  Trash2,
  ExternalLink,
  Filter
} from 'lucide-react';

export const NotificationsPage: React.FC = () => {
  const {
    db,
    setCurrentPage,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    formatDateTime
  } = useErp();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const filteredNotifs = useMemo(() => {
    return db.notifications.filter(n => {
      if (filter === 'unread' && n.read) return false;
      return true;
    });
  }, [db.notifications, filter]);

  const unreadCount = db.notifications.filter(n => !n.read).length;

  const handleActionClick = (linkPage?: string) => {
    if (linkPage) {
      setCurrentPage(linkPage);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Top Banner & Controls */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-bold text-slate-900 text-base">Notification Center</h2>
            <p className="text-xs text-slate-400">
              {unreadCount > 0 ? `${unreadCount} unread system alerts requiring attention` : 'All alerts caught up'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              onClick={markAllNotificationsRead}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Mark All Read</span>
            </button>
          )}

          {db.notifications.length > 0 && (
            <button
              onClick={clearNotifications}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear History</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            filter === 'all'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          All Alerts ({db.notifications.length})
        </button>
        <button
          onClick={() => setFilter('unread')}
          className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            filter === 'unread'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          Unread Only ({unreadCount})
        </button>
      </div>

      {/* Notifications List */}
      <div className="space-y-2.5">
        {filteredNotifs.length === 0 ? (
          <div className="py-16 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
            <Bell className="w-10 h-10 mx-auto mb-2 opacity-30 text-indigo-500" />
            <div className="text-sm font-semibold text-slate-600">No notifications</div>
            <div className="text-xs text-slate-400 mt-0.5">
              {filter === 'unread'
                ? 'You have addressed all unread alerts'
                : 'System alerts and inventory updates will appear here'}
            </div>
          </div>
        ) : (
          filteredNotifs.map(n => {
            let Icon = Info;
            let iconColor = 'bg-emerald-100 text-emerald-600';
            if (n.type === 'warning') {
              Icon = AlertTriangle;
              iconColor = 'bg-amber-100 text-amber-600';
            } else if (n.type === 'success') {
              Icon = CheckCircle;
              iconColor = 'bg-emerald-100 text-emerald-600';
            } else if (n.type === 'error') {
              Icon = AlertCircle;
              iconColor = 'bg-red-100 text-red-600';
            }

            return (
              <div
                key={n.id}
                className={`p-4 rounded-2xl border transition-all duration-150 flex items-start justify-between gap-3 ${
                  n.read
                    ? 'bg-white border-slate-200/80 text-slate-600'
                    : 'bg-indigo-50/40 border-indigo-200 shadow-2xs text-slate-900'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className={`w-8 h-8 rounded-xl ${iconColor} flex items-center justify-center flex-shrink-0 mt-0.5`}>
                    <Icon className="w-4 h-4" />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs sm:text-sm font-bold text-slate-900">{n.title}</h4>
                      {!n.read && (
                        <span className="w-2 h-2 rounded-full bg-indigo-600 flex-shrink-0"></span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                    <div className="text-[10px] text-slate-400 font-mono mt-1.5">
                      {formatDateTime(n.createdAt)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {n.linkPage && (
                    <button
                      onClick={() => {
                        markNotificationRead(n.id);
                        handleActionClick(n.linkPage);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-indigo-300 text-indigo-600 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>View</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}

                  {!n.read && (
                    <button
                      onClick={() => markNotificationRead(n.id)}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                      title="Mark as read"
                    >
                      <Check className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
