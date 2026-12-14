import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { mn } from '@/domain/i18n/mn';
import { initialRealtimeState, useRealtimeStore } from '@/store/realtime';

import { RealtimeStatus } from './RealtimeStatus';

const t = mn.common.realtime;

beforeEach(() => {
  useRealtimeStore.setState(initialRealtimeState);
});

describe('RealtimeStatus (D110)', () => {
  it('эхлээгүй бол юу ч зурахгүй', () => {
    const { container } = render(<RealtimeStatus />);
    expect(container).toBeEmptyDOMElement();
  });

  it('холбогдсон дэлгэцийн тоо ба холболтгүй төлөв', () => {
    useRealtimeStore.setState({ status: 'online', clientId: 'a', clients: 3 });
    const { rerender } = render(<RealtimeStatus />);
    expect(screen.getByText(t.online(3))).toBeInTheDocument();
    useRealtimeStore.setState({ status: 'offline', clientId: null, clients: 0 });
    rerender(<RealtimeStatus />);
    expect(screen.getByText(t.offline)).toBeInTheDocument();
  });
});
