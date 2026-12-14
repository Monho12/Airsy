import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { mn } from '@/domain/i18n/mn';

import { SideDrawer } from './SideDrawer';

function Harness({ side }: { side: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  return (
    <SideDrawer
      side={side}
      id="drawer"
      label="Самбар"
      open={open}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      icon={null}
    >
      <button type="button">Дотор</button>
    </SideDrawer>
  );
}

const handle = () => screen.getByRole('button', { name: 'Самбар' });

/** Заагчийг (x0,y) → (x1,y) хөдөлгөнө */
function swipe(element: Element, x0: number, x1: number) {
  fireEvent.pointerDown(element, { button: 0, pointerId: 1, clientX: x0, clientY: 200 });
  fireEvent.pointerMove(element, { pointerId: 1, clientX: (x0 + x1) / 2, clientY: 200 });
  fireEvent.pointerMove(element, { pointerId: 1, clientX: x1, clientY: 202 });
  fireEvent.pointerUp(element, { pointerId: 1 });
}

describe('SideDrawer (D121)', () => {
  it('бариулыг дарахад нээгдэж, «хаах» товчоор хаагдана', async () => {
    const user = userEvent.setup();
    render(<Harness side="right" />);
    const panel = document.getElementById('drawer')!;
    expect(panel).toHaveAttribute('inert');
    await user.click(handle());
    expect(handle()).toHaveAttribute('aria-expanded', 'true');
    expect(panel).not.toHaveAttribute('inert');
    await user.click(screen.getByRole('button', { name: mn.common.drawer.close('Самбар') }));
    expect(handle()).toHaveAttribute('aria-expanded', 'false');
    expect(handle()).toHaveFocus();
  });

  it('баруун захаас зүүн тийш шудрахад нээгдэж, баруун тийш шудрахад хаагдана', () => {
    const { container } = render(<Harness side="right" />);
    swipe(container.querySelector('.side-drawer__edge')!, 600, 500);
    expect(handle()).toHaveAttribute('aria-expanded', 'true');
    // Нээлттэй үед захын зурвас байхгүй (3D-ийн удирдлагыг хаахгүй)
    expect(container.querySelector('.side-drawer__edge')).toBeNull();
    swipe(document.getElementById('drawer')!, 300, 420);
    expect(handle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('бариул дээрээс хулганаар гулсуулж нээхэд дараах click хаахгүй (D123)', () => {
    render(<Harness side="left" />);
    swipe(handle(), 10, 120);
    // Браузер pointerup-ийн дараа ижил товч дээр click үүсгэнэ
    fireEvent.click(handle());
    expect(handle()).toHaveAttribute('aria-expanded', 'true');
    // Дараагийн жинхэнэ click хэвийн ажиллана
    fireEvent.click(handle());
    expect(handle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('зүүн самбар буруу чиглэлд шудрахад нээгдэхгүй', () => {
    const { container } = render(<Harness side="left" />);
    swipe(container.querySelector('.side-drawer__edge')!, 50, 0);
    expect(handle()).toHaveAttribute('aria-expanded', 'false');
    swipe(container.querySelector('.side-drawer__edge')!, 0, 90);
    expect(handle()).toHaveAttribute('aria-expanded', 'true');
  });

  it('самбар дотор focus байхад Esc хаана', async () => {
    const user = userEvent.setup();
    render(<Harness side="left" />);
    await user.click(handle());
    screen.getByRole('button', { name: 'Дотор' }).focus();
    await user.keyboard('{Escape}');
    expect(handle()).toHaveAttribute('aria-expanded', 'false');
  });
});
