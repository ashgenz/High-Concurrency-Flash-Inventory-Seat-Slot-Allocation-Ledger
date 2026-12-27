// Ghost hold rules shared by the Cinema and Coldplay pages. Owner: Aliza.
//  - payment time ends      -> the backend gives extra time once (GRACE phase)
//  - tab hidden             -> seats kept AWAY_SECONDS, then released
//  - window closed/refresh  -> browser warning, then released straight away
//  - other page / Back      -> "Stay or leave" dialog, leaving releases the seats
// Pass paying=true while a payment is running: seats are then never released by these rules.
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';

export const AWAY_SECONDS = 30;
const EXTEND_BEFORE_MS = 5000; // ask for extra time just before the hold ends

export default function useGhostHold({ holdId = null, expiresAt = 0, paying = false, onExtended, onRelease }) {
  const navigate = useNavigate();
  const [now, setNow] = useState(Date.now());
  const [leaveTo, setLeaveTo] = useState(null); // { path } or { back: true }
  const [notice, setNotice] = useState('');

  // The first expiry of a hold is the time to pay; anything added later is extra time.
  const payBy = useRef({ holdId: null, at: 0 });
  if (payBy.current.holdId !== holdId) payBy.current = { holdId, at: expiresAt };

  const active = Boolean(holdId) && expiresAt > now;
  let phase = 'NONE';
  if (active) phase = now < payBy.current.at ? 'HELD' : 'GRACE';
  const secondsLeft = active ? Math.ceil(((phase === 'HELD' ? payBy.current.at : expiresAt) - now) / 1000) : 0;

  const latest = useRef({});
  latest.current = { active, paying, holdId, onRelease, onExtended };
  const releasedId = useRef(null);
  const askedId = useRef(null);
  const leaving = useRef(false);

  const release = useCallback(async () => {
    const { active: isActive, holdId: id, onRelease: run } = latest.current;
    if (!isActive || releasedId.current === id) return;
    releasedId.current = id; // release each hold once
    await run?.();
  }, []);

  useEffect(() => {
    if (!holdId) return undefined;
    setNow(Date.now());
    setNotice('');
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [holdId]);

  // Payment not done in time: ask the backend for the extra seconds, once.
  useEffect(() => {
    if (!active || askedId.current === holdId || expiresAt - now > EXTEND_BEFORE_MS) return;
    askedId.current = holdId;
    api
      .extendHold(holdId)
      .then((h) => {
        if (latest.current.holdId === holdId) latest.current.onExtended?.(h.expiresAt);
      })
      .catch(() => {}); // no extra time: the hold ends normally
  }, [active, holdId, expiresAt, now]);

  // Tab hidden: countdown in the tab title, then release.
  useEffect(() => {
    if (!active) return undefined;
    const title = document.title;
    let timer = null;
    let until = 0;
    const stop = () => {
      clearInterval(timer);
      timer = null;
      document.title = title;
    };
    const check = () => {
      if (latest.current.paying) return stop();
      const left = Math.ceil((until - Date.now()) / 1000);
      if (left > 0) {
        document.title = `(${left}s) Seats on hold`;
        return undefined;
      }
      stop();
      setNotice(`Your seats were released because you were away for more than ${AWAY_SECONDS} seconds.`);
      return release();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (latest.current.paying || timer) return;
        until = Date.now() + AWAY_SECONDS * 1000;
        timer = setInterval(check, 1000);
        check();
      } else if (timer) {
        if (Date.now() >= until) check();
        else stop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer) stop();
    };
  }, [active, release]);

  // Close or refresh: the browser shows its own warning, then the seats are released.
  useEffect(() => {
    if (!active) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const close = () => {
      if (!latest.current.paying) release();
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('pagehide', close);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('pagehide', close);
    };
  }, [active, release]);

  // Links to another page of our site: ask first.
  useEffect(() => {
    if (!active) return undefined;
    const onClick = (e) => {
      const link = e.target.closest?.('a[href]');
      if (!link || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || link.target === '_blank') return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaveTo({ path: url.pathname + url.search });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [active]);

  // Back button: an extra history entry catches the first press.
  const pushGuard = () => window.history.pushState({ ...window.history.state, ghostHold: true }, '');
  useEffect(() => {
    if (!active) return undefined;
    leaving.current = false;
    pushGuard();
    const onPop = () => {
      if (!leaving.current) setLeaveTo({ back: true });
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      setLeaveTo((to) => (leaving.current ? to : null));
      if (!leaving.current && window.history.state?.ghostHold) window.history.back();
    };
  }, [active]);

  // Page left some other way (e.g. logout): do not keep the seats.
  useEffect(
    () => () => {
      if (!latest.current.paying) release();
    },
    [release]
  );

  const stay = () => {
    if (leaveTo?.back) pushGuard();
    setLeaveTo(null);
  };
  const leave = async () => {
    const to = leaveTo;
    leaving.current = true;
    setLeaveTo(null);
    await release();
    if (to?.back) navigate(-1);
    else if (to) navigate(to.path, { replace: true });
  };

  return {
    phase,
    secondsLeft,
    guard: { asking: active && Boolean(leaveTo), paying, notice, onStay: stay, onLeave: leave, onDismiss: () => setNotice('') },
  };
}
