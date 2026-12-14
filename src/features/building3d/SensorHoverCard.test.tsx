import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildingConfig } from '@/test/domain/building';
import { floorLabelMn, mn } from '@/domain/i18n/mn';
import { createMockSnapshot } from '@/store/mockSnapshot';

import { SensorHoverCard } from './SensorHoverCard';

describe('SensorHoverCard (D122)', () => {
  it('нэр, давхар ба 5 утгыг л харуулна; хэвийн утганд төлөвийн үг давтагдахгүй', () => {
    const snapshot = createMockSnapshot();
    const { container } = render(
      <SensorHoverCard areaId="F02-B" snapshot={snapshot} config={buildingConfig} />,
    );
    const area = buildingConfig.areas['F02-B']!;
    expect(screen.getByText(area.name)).toBeInTheDocument();
    expect(screen.getByText(floorLabelMn(2))).toBeInTheDocument();
    const rows = container.querySelectorAll('.sensor-card__row');
    expect(rows).toHaveLength(5);
    expect(within(container).queryByText(mn.classification.statusLabel.normal)).toBeNull();
  });

  it('холболтгүй мэдрэгч «—» ба дэлгэц уншигчид «Өгөгдөлгүй», холболтын мөр гарна; 0 биш (FR-M5)', () => {
    const snapshot = createMockSnapshot();
    const { container } = render(
      <SensorHoverCard areaId="F04-A" snapshot={snapshot} config={buildingConfig} />,
    );
    const offline = container.querySelector<HTMLElement>(
      '.sensor-card__row[data-status="offline"]',
    );
    expect(offline).not.toBeNull();
    expect(offline).toHaveTextContent('—');
    expect(offline).toHaveTextContent(mn.common.noData);
    expect(offline).not.toHaveTextContent(/(^|\D)0(\D|$)/);
    expect(screen.getByText(mn.common.sensorsOffline(1))).toBeInTheDocument();
  });
});
