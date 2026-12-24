import { Button, Notice } from '../../components/ui';
import { OverviewTileRow } from './artisan-todo';
import type { OverviewTile } from './work-items';

export function BuyerOverviewTiles({
  tiles,
  error,
  retry,
}: {
  tiles: OverviewTile[];
  error: unknown;
  retry: () => void;
}) {
  return (
    <>
      <OverviewTileRow tiles={tiles} />
      {Boolean(error) && (
        <Notice
          tone="error"
          action={
            <Button type="button" tone="quiet" onClick={retry}>
              Thử lại
            </Button>
          }
        >
          Không tải được một số số liệu tổng quan.
        </Notice>
      )}
    </>
  );
}
