import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight, Check, Shield } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { Modal } from '../../design/components/Modal';
import { Alert } from '../../design/components/Alert';
import { Skeleton } from '../../design/components/Skeleton';
import { ProductIcon } from '../../design/components/ProductIcon';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { ConnectedProduct } from '../../services/types';

const SCOPE_LABELS: Record<string, string> = {
  openid: 'Verify your Opastar identity',
  profile: 'Display name, username, and profile photo',
  email: 'Verified email address',
  offline_access: 'Keep access connected when offline',
};

function formatScopeLabel(scope: string): string {
  return SCOPE_LABELS[scope] ?? `Access "${scope}"`;
}

export function ProductsPage() {
  const backend = useBackend();
  const { showToast } = useToast();
  const copy = contentEn.account.products;

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [products, setProducts] = useState<ConnectedProduct[]>([]);
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectedProduct | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await backend.preferences.listConnectedProducts();
      setProducts(list);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load connected apps right now.'
      );
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  const handleDisconnect = async () => {
    if (!disconnectTarget || busyId) return;
    const target = disconnectTarget;
    setBusyId(target.id);
    try {
      const updated = await backend.preferences.disconnectProduct(target.id);
      setProducts(updated);
      showToast(`Disconnected ${target.name}.`, 'info');
      setDisconnectTarget(null);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Unable to disconnect ${target.name}.`,
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReconnect = async (product: ConnectedProduct) => {
    if (busyId) return;
    setBusyId(product.id);
    try {
      const updated = await backend.preferences.reconnectProduct(product.id);
      setProducts(updated);
      showToast(`Reconnected ${product.name}.`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : `Unable to reconnect ${product.name}.`,
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const activeProducts = products.filter((p) => p.status === 'Active');
  const disconnectedProducts = products.filter((p) => p.status === 'Disconnected');

  const renderProductCard = (product: ConnectedProduct) => {
    const isActive = product.status === 'Active';
    const isBusy = busyId === product.id;

    return (
      <Card key={product.id} variant="surface" padding="lg">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
              <ProductIcon productId={product.id} domain={product.domain} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[17px] sm:text-[18px] font-semibold break-words">
                    {product.name}
                  </h2>
                  <Badge variant={isActive ? 'success' : 'warning'}>
                    {isActive ? 'Connected' : 'Authorization required'}
                  </Badge>
                </div>
                <p
                  style={{ color: 'var(--color-text-secondary)' }}
                  className="text-[13px] mt-0.5 tabular-nums break-words"
                >
                  {product.domain} · {product.firstParty ? 'Opastar app' : 'Third-party app'}
                  {product.lastUsed ? ` · Last used: ${product.lastUsed}` : ''}
                </p>
                {product.description && (
                  <p
                    style={{ color: 'var(--color-text-secondary)' }}
                    className="text-[14px] leading-[1.5] mt-2 break-words"
                  >
                    {product.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:pt-0.5">
              {isActive ? (
                <>
                  <a href={product.href} target="_blank" rel="noopener noreferrer">
                    <Button
                      variant="secondary"
                      size="sm"
                      rightIcon={<ArrowUpRight className="h-3.5 w-3.5" />}
                    >
                      {copy.openAction}
                    </Button>
                  </a>
                  <Button
                    variant="text"
                    size="sm"
                    disabled={Boolean(busyId)}
                    onClick={() => setDisconnectTarget(product)}
                  >
                    {copy.disconnectAction}
                  </Button>
                </>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  loading={isBusy}
                  disabled={Boolean(busyId) && !isBusy}
                  onClick={() => handleReconnect(product)}
                >
                  Reconnect
                </Button>
              )}
            </div>
          </div>

          {product.scopes && product.scopes.length > 0 && (
            <div
              style={{
                backgroundColor: 'var(--color-surface-2)',
                borderColor: 'var(--color-border-subtle)',
              }}
              className="rounded-[12px] border px-3.5 py-2.5"
            >
              <div className="flex items-center gap-1.5 text-[12px] font-semibold mb-1.5" style={{ color: 'var(--color-text-secondary)' }}>
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>{isActive ? 'Granted permissions' : 'Requested permissions if reconnected'}</span>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                {product.scopes.map((scope) => (
                  <li key={scope} className="flex items-center gap-2 text-[13px]">
                    <Check
                      style={{ color: isActive ? 'var(--color-success)' : 'var(--color-text-secondary)' }}
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span className="truncate">{formatScopeLabel(scope)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>
    );
  };

  return (
    <AccountLayout>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="type-h2 text-[28px] sm:text-[32px]">{copy.title}</h1>
          <p style={{ color: 'var(--color-text-secondary)' }} className="text-[15px] mt-1">
            {copy.subtitle}
          </p>
        </div>

        {loadError && (
          <Alert variant="error" title="Could not load connected apps">
            <div className="flex flex-wrap items-center justify-between gap-3 mt-1">
              <span>{loadError}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadProducts()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {loading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-36 w-full" rounded="lg" />
            <Skeleton className="h-36 w-full" rounded="lg" />
          </div>
        ) : products.length === 0 ? (
          <Card variant="surface" padding="lg">
            <p className="text-[16px] font-semibold">{copy.emptyTitle}</p>
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] mt-1">
              {copy.emptyBody}
            </p>
          </Card>
        ) : (
          <div className="flex flex-col gap-6">
            {activeProducts.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="type-h3 text-[17px]">
                  Connected apps ({activeProducts.length})
                </h2>
                <div className="flex flex-col gap-4">
                  {activeProducts.map(renderProductCard)}
                </div>
              </section>
            )}

            {disconnectedProducts.length > 0 && (
              <section className="flex flex-col gap-3">
                <h2 className="type-h3 text-[17px]">
                  Disconnected apps ({disconnectedProducts.length})
                </h2>
                <div className="flex flex-col gap-4">
                  {disconnectedProducts.map(renderProductCard)}
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(disconnectTarget)}
        onClose={() => !busyId && setDisconnectTarget(null)}
        title={`Disconnect ${disconnectTarget?.name ?? ''}?`}
        description="You will be signed out of this product, and it will no longer refresh your session until you sign in again."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={Boolean(busyId)}
              onClick={() => setDisconnectTarget(null)}
            >
              Cancel
            </Button>
            <Button variant="danger" loading={Boolean(busyId)} onClick={handleDisconnect}>
              Disconnect
            </Button>
          </>
        }
      >
        <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] leading-[1.5]">
          Your data inside {disconnectTarget?.name} stays untouched and can be accessed whenever you
          sign back in with your Opastar Account.
        </p>
      </Modal>
    </AccountLayout>
  );
}
