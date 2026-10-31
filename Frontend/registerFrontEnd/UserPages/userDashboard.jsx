import React, {
    useCallback,
    useEffect,
    useMemo,
    useState,
  } from 'react';
  import {
    Link,
    useLocation,
    useNavigate,
  } from 'react-router-dom';
  import { userApi } from '../config/axios';
  import './AccountDashboard.css';
  
  /*
   * Keep API paths in one place.
   *
   * /user-orders/get-orders is the existing BakersBurns route.
   * Confirm the other four paths against the backend routers and adjust here
   * if their mounted paths differ.
   */
  export const ACCOUNT_ENDPOINTS = Object.freeze({
    profile: '/account/me',
    orders: '/user-orders/get-orders',
    events: '/account/events',
    messages: '/account/messages/unread-count',
    preferences: '/user/preferences',
  });
  
  const EMPTY_ACCOUNT_DATA = Object.freeze({
    user: null,
    orders: [],
    events: [],
    unreadMessageCount: 0,
    preferences: {
      isOptedInForPromotions: false,
      isOptedInForEmailUpdates: false,
    },
  });
  
  const EMPTY_SECTION_ERRORS = Object.freeze({
    profile: '',
    orders: '',
    events: '',
    messages: '',
    preferences: '',
  });
  
  const SECTION_ERROR_MESSAGES = Object.freeze({
    profile: 'Your profile could not be loaded.',
    orders: 'Your recent orders could not be loaded.',
    events: 'Your event reservations could not be loaded.',
    messages: 'Your unread-message count could not be loaded.',
    preferences: 'Your email preferences could not be loaded.',
  });
  
  const isUnauthorizedError = (error) =>
    error?.response?.status === 401;
  
  const asArray = (value) =>
    Array.isArray(value) ? value : [];
  
  const asFiniteNumber = (value, fallback = 0) => {
    const parsedValue = Number(value);
    return Number.isFinite(parsedValue)
      ? parsedValue
      : fallback;
  };
  
  const formatCurrency = (value) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(asFiniteNumber(value));
  
  const formatDate = (value, fallback = 'Date unavailable') => {
    if (!value) {
      return fallback;
    }
  
    const date = new Date(value);
  
    if (Number.isNaN(date.getTime())) {
      return fallback;
    }
  
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  };
  
  const getOrderDate = (order) =>
    order?.createdAt ||
    order?.orderDate ||
    order?.updatedAt ||
    null;
  
  const getEventDate = (event) =>
    event?.occurrenceDate ||
    event?.occurrence_date ||
    event?.date ||
    event?.startDate ||
    null;
  
  const getEventName = (event) =>
    event?.eventName ||
    event?.name ||
    event?.Event?.name ||
    'BakersBurns event';
  
  const getEventQuantity = (event) =>
    Math.max(
      0,
      asFiniteNumber(
        event?.quantity ??
          event?.ticketQuantity ??
          event?.tickets,
        0
      )
    );
  
  const getEventTotal = (event) => {
    if (event?.total !== undefined) {
      return asFiniteNumber(event.total);
    }
  
    if (event?.totalAmount !== undefined) {
      return asFiniteNumber(event.totalAmount);
    }
  
    const quantity = getEventQuantity(event);
    const unitAmountInCents = asFiniteNumber(
      event?.unit_amount ?? event?.unitAmount,
      0
    );
  
    return (quantity * unitAmountInCents) / 100;
  };
  
  const normalizeStatus = (value, fallback = 'Processing') => {
    const status = String(value || fallback).trim();
    return status || fallback;
  };
  
  const getStatusClassName = (value) =>
    normalizeStatus(value)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  
  const normalizeProfileResponse = (response) =>
    response?.data?.user ||
    response?.data?.account ||
    response?.data ||
    null;
  
  const normalizeOrdersResponse = (response) =>
    asArray(
      response?.data?.orders ??
        response?.data?.data ??
        response?.data
    );
  
  const normalizeEventsResponse = (response) =>
    asArray(
      response?.data?.reservations ??
        response?.data?.events ??
        response?.data?.data ??
        response?.data
    );
  
  const normalizeUnreadCountResponse = (response) =>
    Math.max(
      0,
      asFiniteNumber(
        response?.data?.unreadMessageCount ??
          response?.data?.unreadCount ??
          response?.data?.count,
        0
      )
    );
  
  const normalizePreferencesResponse = (response) => ({
    isOptedInForPromotions:
      response?.data?.isOptedInForPromotions === true,
    isOptedInForEmailUpdates:
      response?.data?.isOptedInForEmailUpdates === true,
  });
  
  const SectionMessage = ({ children }) => (
    <div className="bb-account-dashboard__section-message">
      {children}
    </div>
  );
  
  const AccountDashboard = () => {
    const navigate = useNavigate();
    const location = useLocation();
  
    const [accountData, setAccountData] = useState(
      EMPTY_ACCOUNT_DATA
    );
    const [sectionErrors, setSectionErrors] = useState(
      EMPTY_SECTION_ERRORS
    );
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
  
    const loadDashboard = useCallback(
      async ({ signal, refresh = false } = {}) => {
        if (refresh) {
          setIsRefreshing(true);
        } else {
          setIsLoading(true);
        }
  
        const requests = [
          {
            key: 'profile',
            request: userApi.get(ACCOUNT_ENDPOINTS.profile, {
              signal,
            }),
            normalize: normalizeProfileResponse,
          },
          {
            key: 'orders',
            request: userApi.get(ACCOUNT_ENDPOINTS.orders, {
              signal,
            }),
            normalize: normalizeOrdersResponse,
          },
          {
            key: 'events',
            request: userApi.get(ACCOUNT_ENDPOINTS.events, {
              signal,
            }),
            normalize: normalizeEventsResponse,
          },
          {
            key: 'messages',
            request: userApi.get(ACCOUNT_ENDPOINTS.messages, {
              signal,
            }),
            normalize: normalizeUnreadCountResponse,
          },
          {
            key: 'preferences',
            request: userApi.get(
              ACCOUNT_ENDPOINTS.preferences,
              { signal }
            ),
            normalize: normalizePreferencesResponse,
          },
        ];
  
        try {
          const results = await Promise.allSettled(
            requests.map(({ request }) => request)
          );
  
          if (signal?.aborted) {
            return;
          }
  
          const unauthorizedResult = results.find(
            (result) =>
              result.status === 'rejected' &&
              isUnauthorizedError(result.reason)
          );
  
          if (unauthorizedResult) {
            navigate('/login', {
              replace: true,
              state: {
                from: `${location.pathname}${location.search}`,
                message:
                  'Please log in to view your account.',
              },
            });
            return;
          }
  
          const nextErrors = { ...EMPTY_SECTION_ERRORS };
  
          setAccountData((currentData) => {
            const nextData = { ...currentData };
  
            results.forEach((result, index) => {
              const { key, normalize } = requests[index];
  
              if (result.status === 'fulfilled') {
                const normalizedValue = normalize(result.value);
  
                if (key === 'profile') {
                  nextData.user = normalizedValue;
                } else if (key === 'messages') {
                  nextData.unreadMessageCount = normalizedValue;
                } else {
                  nextData[key] = normalizedValue;
                }
              } else if (
                result.reason?.name !== 'CanceledError' &&
                result.reason?.code !== 'ERR_CANCELED'
              ) {
                nextErrors[key] =
                  SECTION_ERROR_MESSAGES[key];
              }
            });
  
            return nextData;
          });
  
          setSectionErrors(nextErrors);
        } finally {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      },
      [
        location.pathname,
        location.search,
        navigate,
      ]
    );
  
    useEffect(() => {
      const controller = new AbortController();
  
      loadDashboard({ signal: controller.signal });
  
      return () => controller.abort();
    }, [loadDashboard]);
  
    const recentOrders = useMemo(
      () =>
        [...accountData.orders]
          .sort(
            (firstOrder, secondOrder) =>
              new Date(getOrderDate(secondOrder) || 0) -
              new Date(getOrderDate(firstOrder) || 0)
          )
          .slice(0, 3),
      [accountData.orders]
    );
  
    const allUpcomingEvents = useMemo(() => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
  
      return [...accountData.events]
        .filter((event) => {
          const status = normalizeStatus(
            event?.status,
            'paid'
          ).toLowerCase();
  
          if (
            status === 'refunded' ||
            status === 'cancelled' ||
            status === 'canceled'
          ) {
            return false;
          }
  
          const eventDate = new Date(getEventDate(event));
  
          return (
            !Number.isNaN(eventDate.getTime()) &&
            eventDate >= today
          );
        })
        .sort(
          (firstEvent, secondEvent) =>
            new Date(getEventDate(firstEvent)) -
            new Date(getEventDate(secondEvent))
        );
    }, [accountData.events]);
  
    const upcomingEvents = allUpcomingEvents.slice(0, 3);
  
    const displayName =
      accountData.user?.username ||
      accountData.user?.firstName ||
      'there';
  
    const hasEmailUpdates =
      accountData.preferences.isOptedInForPromotions ||
      accountData.preferences.isOptedInForEmailUpdates;
  
    if (isLoading) {
      return (
        <main
          className="bb-account-dashboard"
          aria-busy="true"
          aria-label="Loading account dashboard"
        >
          <div className="bb-account-dashboard__shell">
            <div className="bb-account-dashboard__skeleton bb-account-dashboard__skeleton--hero" />
            <div className="bb-account-dashboard__stats">
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className="bb-account-dashboard__skeleton bb-account-dashboard__skeleton--stat"
                />
              ))}
            </div>
            <div className="bb-account-dashboard__content-grid">
              <div className="bb-account-dashboard__skeleton bb-account-dashboard__skeleton--panel" />
              <div className="bb-account-dashboard__skeleton bb-account-dashboard__skeleton--panel" />
            </div>
          </div>
        </main>
      );
    }
  
    return (
      <main className="bb-account-dashboard">
        <div className="bb-account-dashboard__shell">
          <header className="bb-account-dashboard__hero">
            <div>
              <p className="bb-account-dashboard__eyebrow">
                BakersBurns account
              </p>
              <h1>Welcome back, {displayName}</h1>
              <p className="bb-account-dashboard__intro">
                Track your orders, manage event reservations,
                check messages, and update your account.
              </p>
            </div>
  
            <button
              type="button"
              className="bb-account-dashboard__refresh"
              onClick={() => loadDashboard({ refresh: true })}
              disabled={isRefreshing}
            >
              {isRefreshing ? 'Refreshing…' : 'Refresh'}
            </button>
          </header>
  
          {sectionErrors.profile ? (
            <div
              className="bb-account-dashboard__notice"
              role="status"
            >
              {sectionErrors.profile}
            </div>
          ) : null}
  
          <section
            className="bb-account-dashboard__stats"
            aria-label="Account summary"
          >
            <Link
              to="/account/orders"
              className="bb-account-dashboard__stat-card"
            >
              <span>Orders</span>
              <strong>{accountData.orders.length}</strong>
              <small>View purchase history</small>
            </Link>
  
            <Link
              to="/account/events"
              className="bb-account-dashboard__stat-card"
            >
              <span>Upcoming events</span>
              <strong>{allUpcomingEvents.length}</strong>
              <small>View reservations</small>
            </Link>
  
            <Link
              to="/account/messages"
              className="bb-account-dashboard__stat-card"
            >
              <span>Unread messages</span>
              <strong>
                {accountData.unreadMessageCount}
              </strong>
              <small>Open your inbox</small>
            </Link>
  
            <Link
              to="/account/settings"
              className="bb-account-dashboard__stat-card"
            >
              <span>Email updates</span>
              <strong>{hasEmailUpdates ? 'On' : 'Off'}</strong>
              <small>Manage preferences</small>
            </Link>
          </section>
  
          <div className="bb-account-dashboard__content-grid">
            <section className="bb-account-dashboard__panel">
              <div className="bb-account-dashboard__panel-heading">
                <div>
                  <p className="bb-account-dashboard__panel-eyebrow">
                    Purchases
                  </p>
                  <h2>Recent orders</h2>
                </div>
                <Link to="/account/orders">View all</Link>
              </div>
  
              {sectionErrors.orders ? (
                <SectionMessage>
                  {sectionErrors.orders}
                </SectionMessage>
              ) : recentOrders.length === 0 ? (
                <SectionMessage>
                  <p>You have not placed an order yet.</p>
                  <Link to="/store">Explore the store</Link>
                </SectionMessage>
              ) : (
                <div className="bb-account-dashboard__item-list">
                  {recentOrders.map((order) => {
                    const status = normalizeStatus(order.status);
  
                    return (
                      <Link
                        key={order.id}
                        to={`/account/orders/${order.id}`}
                        className="bb-account-dashboard__list-item"
                      >
                        <div>
                          <strong>Order #{order.id}</strong>
                          <span>
                            {formatDate(getOrderDate(order))}
                          </span>
                        </div>
                        <div className="bb-account-dashboard__item-meta">
                          <strong>
                            {formatCurrency(order.total)}
                          </strong>
                          <span
                            className={`bb-account-dashboard__status bb-account-dashboard__status--${getStatusClassName(
                              status
                            )}`}
                          >
                            {status}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
  
            <section className="bb-account-dashboard__panel">
              <div className="bb-account-dashboard__panel-heading">
                <div>
                  <p className="bb-account-dashboard__panel-eyebrow">
                    Reservations
                  </p>
                  <h2>Upcoming events</h2>
                </div>
                <Link to="/account/events">View all</Link>
              </div>
  
              {sectionErrors.events ? (
                <SectionMessage>
                  {sectionErrors.events}
                </SectionMessage>
              ) : upcomingEvents.length === 0 ? (
                <SectionMessage>
                  <p>You have no upcoming reservations.</p>
                  <Link to="/events">Browse events</Link>
                </SectionMessage>
              ) : (
                <div className="bb-account-dashboard__item-list">
                  {upcomingEvents.map((event, index) => {
                    const eventId =
                      event.id ||
                      event.reservationId ||
                      `${getEventName(event)}-${getEventDate(
                        event
                      )}-${index}`;
  
                    return (
                      <Link
                        key={eventId}
                        to="/account/events"
                        className="bb-account-dashboard__list-item"
                      >
                        <div>
                          <strong>{getEventName(event)}</strong>
                          <span>
                            {formatDate(getEventDate(event))}
                          </span>
                        </div>
                        <div className="bb-account-dashboard__item-meta">
                          <strong>
                            {getEventQuantity(event)}{' '}
                            {getEventQuantity(event) === 1
                              ? 'ticket'
                              : 'tickets'}
                          </strong>
                          <span>
                            {formatCurrency(getEventTotal(event))}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
  
          <section className="bb-account-dashboard__quick-links">
            <div className="bb-account-dashboard__panel-heading">
              <div>
                <p className="bb-account-dashboard__panel-eyebrow">
                  Account tools
                </p>
                <h2>Manage your account</h2>
              </div>
            </div>
  
            <div className="bb-account-dashboard__quick-grid">
              <Link to="/account/orders">
                <strong>Orders</strong>
                <span>
                  Review products, totals, shipping, and tracking.
                </span>
              </Link>
  
              <Link to="/account/events">
                <strong>Event reservations</strong>
                <span>
                  Review dates, ticket quantities, and status.
                </span>
              </Link>
  
              <Link to="/account/messages">
                <strong>Messages</strong>
                <span>
                  Continue conversations with BakersBurns.
                </span>
              </Link>
  
              <Link to="/account/settings">
                <strong>Profile and settings</strong>
                <span>
                  Update your profile, password, and preferences.
                </span>
              </Link>
            </div>
          </section>
        </div>
      </main>
    );
  };
  
  export default AccountDashboard;
  