import React, { useCallback, useEffect, useState } from 'react';
import { Laptop, Smartphone, Tablet } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { Modal } from '../../design/components/Modal';
import { Alert } from '../../design/components/Alert';
import { Skeleton } from '../../design/components/Skeleton';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { SessionDevice } from '../../services/types';

const DEVICE_ICONS = {
  laptop: Laptop,
  phone: Smartphone,
  tablet: Tablet,
} as const;

export function DevicesPage() {
  const backend = useBackend();
  const { showToast } = useToast();
  const copy = contentEn.account.devices;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [devices, setDevices] = useState<SessionDevice[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [confirmDevice, setConfirmDevice] = useState<SessionDevice | null>(null);
  const [confirmSignOutOthers, setConfirmSignOutOthers] = useState(false);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await backend.sessions.listDevices();
      setDevices(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load signed-in devices.'
      );
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  const otherDevicesCount = devices.filter((d) => !d.isCurrent).length;

  const handleSignOutDevice = async () => {
    if (!confirmDevice || busyId) return;
    const target = confirmDevice;
    setBusyId(target.id);
    try {
      const updated = await backend.sessions.signOutDevice(target.id);
      setDevices(updated);
      setConfirmDevice(null);
      showToast(`Signed out ${target.deviceName}.`, 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Unable to sign out ${target.deviceName}.`,
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSignOutOthers = async () => {
    if (signingOutAll) return;
    setSigningOutAll(true);
    try {
      const updated = await backend.sessions.signOutOtherDevices();
      setDevices(updated);
      setConfirmSignOutOthers(false);
      showToast('Signed out of all other devices.', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Unable to sign out other devices.',
        'error'
      );
    } finally {
      setSigningOutAll(false);
    }
  };

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="type-h2 text-[28px] sm:text-[32px]">{copy.title}</h1>
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] mt-1">
              {copy.subtitle}
            </p>
          </div>
          {otherDevicesCount > 0 && (
            <Button
              variant="secondary"
              size="sm"
              loading={signingOutAll}
              onClick={() => setConfirmSignOutOthers(true)}
            >
              {copy.signOutOtherButton}
            </Button>
          )}
        </div>

        {loadError && (
          <Alert variant="error" title="Could not load active sessions">
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadDevices()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {loading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-28 w-full" rounded="lg" />
            <Skeleton className="h-28 w-full" rounded="lg" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {devices.map((device) => {
              const Icon = DEVICE_ICONS[device.deviceKind];
              return (
                <Card key={device.id} variant="surface" padding="lg">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <span
                        style={{
                          backgroundColor: 'var(--color-accent-tint)',
                          color: 'var(--color-link)',
                        }}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-[17px] font-semibold break-words">{device.deviceName}</h2>
                          {device.isCurrent ? (
                            <Badge variant="accent">{copy.thisDeviceBadge}</Badge>
                          ) : (
                            <Badge variant="success">Active</Badge>
                          )}
                        </div>
                        <p
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="text-[14px] mt-0.5 break-words"
                        >
                          {device.os} · {device.browser}
                        </p>
                        <p
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="text-[13px] mt-1 tabular-nums break-words"
                        >
                          {device.location} · Last active {device.lastActive}
                        </p>
                      </div>
                    </div>

                    {!device.isCurrent && (
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={busyId === device.id}
                        disabled={Boolean(busyId) || signingOutAll}
                        onClick={() => setConfirmDevice(device)}
                        className="self-start sm:self-center shrink-0"
                      >
                        {copy.signOutDevice}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}

            {!loadError && otherDevicesCount === 0 && (
              <Card variant="surface-2" padding="md">
                <p className="text-[15px] font-semibold">{copy.emptyTitle}</p>
                <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] mt-0.5">
                  {copy.emptyBody}
                </p>
              </Card>
            )}
          </div>
        )}
      </div>

      {/* Warning modal for signing out a specific remote device */}
      <Modal
        open={Boolean(confirmDevice)}
        onClose={() => !busyId && setConfirmDevice(null)}
        title="Sign out remote device?"
        description={
          confirmDevice
            ? `${confirmDevice.deviceName} · ${confirmDevice.os} · ${confirmDevice.browser}`
            : undefined
        }
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmDevice(null)}
              disabled={Boolean(busyId)}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={Boolean(busyId)}
              onClick={handleSignOutDevice}
            >
              Sign out device
            </Button>
          </>
        }
      >
        <Alert variant="warning" title="Immediate session revocation">
          This device will be signed out of Opastar immediately and will require signing in again to
          access your account.
        </Alert>
      </Modal>

      {/* Warning modal for signing out all other devices */}
      <Modal
        open={confirmSignOutOthers}
        onClose={() => !signingOutAll && setConfirmSignOutOthers(false)}
        title="Sign out of all other devices?"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfirmSignOutOthers(false)}
              disabled={signingOutAll}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={signingOutAll}
              onClick={handleSignOutOthers}
            >
              Sign out all other devices
            </Button>
          </>
        }
      >
        <Alert variant="warning" title="All other sessions will end">
          You will remain signed in on this device, while {otherDevicesCount} other active{' '}
          {otherDevicesCount === 1 ? 'session' : 'sessions'} will be revoked immediately.
        </Alert>
      </Modal>
    </AccountLayout>
  );
}
