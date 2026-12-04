import React, { useEffect, useState } from 'react';
import { ArrowUpRight, NotebookPen, Wallet } from 'lucide-react';
import { AccountLayout } from '../../layouts/AccountLayout';
import { Card } from '../../design/components/Card';
import { Badge } from '../../design/components/Badge';
import { Button } from '../../design/components/Button';
import { Modal } from '../../design/components/Modal';
import { Skeleton } from '../../design/components/Skeleton';
import { useToast } from '../../design/components/Toast';
import { contentEn } from '../../content/content.en';
import { useBackend } from '../../lib/useBackend';
import { ConnectedProduct } from '../../services/types';

export function ProductsPage() {
  const backend = useBackend();
  const { showToast } = useToast();
  const copy = contentEn.account.products;

  const [loading, setLoading] = useState(true);
  const [products, setProducts] = useState<ConnectedProduct[]>([]);
  const [disconnectTarget, setDisconnectTarget] = useState<ConnectedProduct | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    backend.preferences
      .listConnectedProducts()
      .then((list) => {
        if (active) setProducts(list);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backend]);

  const handleDisconnect = async () => {
    if (!disconnectTarget) return;
    setBusy(true);
    try {
      const updated = await backend.preferences.disconnectProduct(disconnectTarget.id);
      setProducts(updated);
      showToast(`Disconnected ${disconnectTarget.name}.`, 'info');
      setDisconnectTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async (product: ConnectedProduct) => {
    setBusy(true);
    try {
      const updated = await backend.preferences.reconnectProduct(product.id);
      setProducts(updated);
      showToast(`Reconnected ${product.name}.`, 'success');
    } finally {
      setBusy(false);
    }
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

        {loading ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-32 w-full" rounded="lg" />
            <Skeleton className="h-32 w-full" rounded="lg" />
          </div>
        ) : products.length === 0 ? (
          <Card variant="surface" padding="lg">
            <p className="text-[16px] font-semibold">{copy.emptyTitle}</p>
            <p style={{ color: 'var(--color-text-secondary)' }} className="text-[14px] mt-1">
              {copy.emptyBody}
            </p>
          </Card>
        ) : (
          <div className="flex flex-col gap-4">
            {products.map((product) => {
              const Icon = product.id === 'kespend' ? Wallet : NotebookPen;
              const badgeVariant =
                product.status === 'Active'
                  ? 'success'
                  : product.status === 'Coming soon'
                  ? 'neutral'
                  : 'warning';

              return (
                <Card key={product.id} variant="surface" padding="lg">
                  <div className="flex flex-wrap items-start justify-between gap-4">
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
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-[18px] font-semibold">{product.name}</h2>
                          <Badge variant={badgeVariant}>{product.status}</Badge>
                        </div>
                        <p
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="text-[13px] mt-0.5"
                        >
                          {product.domain} · Last used: {product.lastUsed}
                        </p>
                        <p
                          style={{ color: 'var(--color-text-secondary)' }}
                          className="text-[14px] mt-2"
                        >
                          {product.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {product.status === 'Active' && (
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
                            onClick={() => setDisconnectTarget(product)}
                          >
                            {copy.disconnectAction}
                          </Button>
                        </>
                      )}
                      {product.status === 'Disconnected' && (
                        <Button
                          variant="primary"
                          size="sm"
                          loading={busy}
                          onClick={() => handleReconnect(product)}
                        >
                          Reconnect
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={Boolean(disconnectTarget)}
        onClose={() => setDisconnectTarget(null)}
        title={`Disconnect ${disconnectTarget?.name ?? ''}?`}
        description="You will be signed out of this product, and it will no longer refresh your session until you sign in again."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDisconnectTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy} onClick={handleDisconnect}>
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
