import { render, screen } from '@testing-library/react';
import { theme } from 'antd';
import { describe, expect, it } from 'vitest';
import { setCoarsePointer, setReducedMotion, setViewportWidth } from '@/test/viewport';
import { AppProviders } from './AppProviders';

/** Ant Design'ning amaldagi tokenlarini sahifaga chiqaradi */
function TokenProbe() {
  const { token } = theme.useToken();
  return (
    <output data-testid="token">{JSON.stringify({ controlHeight: token.controlHeight, motion: token.motion })}</output>
  );
}

function renderTokens() {
  render(
    <AppProviders>
      <TokenProbe />
    </AppProviders>,
  );
  return JSON.parse(screen.getByTestId('token').textContent ?? '{}') as { controlHeight: number; motion: boolean };
}

describe('AppProviders — ekranga qarab mavzu', () => {
  it('kompyuterda (sichqoncha) boshqaruv elementlari 40 px, animatsiyalar yoqilgan', () => {
    expect(renderTokens()).toEqual({ controlHeight: 40, motion: true });
  });

  it('telefonda 44 px', () => {
    setViewportWidth(390);
    expect(renderTokens().controlHeight).toBe(44);
  });

  it('keng sensorli ekranda (planshet, 1440 px) ham 44 px', () => {
    setCoarsePointer(true);
    expect(renderTokens().controlHeight).toBe(44);
  });

  it('prefers-reduced-motion — Ant Design animatsiyalari o‘chadi', () => {
    setReducedMotion(true);
    expect(renderTokens().motion).toBe(false);
  });
});
