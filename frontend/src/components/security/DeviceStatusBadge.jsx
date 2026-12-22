import { Smartphone, ShieldCheck, AlertTriangle } from 'lucide-react';
import { getDeviceFingerprint, isSameActiveDevice } from '../../utils/deviceCheck';

export default function DeviceStatusBadge({ userId = 'guest' }) {
  const info = getDeviceFingerprint();
  const allowed = isSameActiveDevice(userId);

  return (
    <div
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
        allowed
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
          : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
      }`}
    >
      <Smartphone className="h-4 w-4 shrink-0" />
      <span className="truncate">
        {allowed ? 'Single device verified' : 'Multiple devices detected'} ({info.platform} · {info.deviceId.slice(0, 8)})
      </span>
      {allowed ? (
        <ShieldCheck className="ml-auto h-4 w-4 shrink-0" />
      ) : (
        <AlertTriangle className="ml-auto h-4 w-4 shrink-0" />
      )}
    </div>
  );
}
