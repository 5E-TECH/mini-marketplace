'use client';

import { Component, type ReactNode } from 'react';

interface QrBoundaryProps {
  children: ReactNode;
}

/**
 * QR bo'limi ishlamay qolsa (kodlovchi xatosi yoki dinamik yuklanadigan qism tarmoq uzilib kelmadi) — faqat shu bo'lim
 * yo'qoladi: oynadagi havola, «Nusxalash» va messenjerlar ishlayveradi, sahifa yiqilmaydi.
 */
export class QrBoundary extends Component<QrBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
