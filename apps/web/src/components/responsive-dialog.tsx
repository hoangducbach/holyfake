"use client";

import { Drawer, Modal, useMediaQuery } from "@heroui/react";
import type { ReactNode } from "react";

type Props = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  heading: ReactNode;
  children: ReactNode;
  footer: ReactNode;
};

/** A Modal from the sm breakpoint up; a bottom Drawer below it. Same content in both. */
export function ResponsiveDialog({ isOpen, onOpenChange, heading, children, footer }: Props) {
  const isDesktop = useMediaQuery("(min-width: 640px)");

  if (isDesktop) {
    return (
      <Modal.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
        <Modal.Container placement="center" scroll="inside" size="md">
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading className="text-xl font-semibold">{heading}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-6 text-foreground">{children}</Modal.Body>
            <Modal.Footer>{footer}</Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    );
  }

  return (
    <Drawer.Backdrop isOpen={isOpen} onOpenChange={onOpenChange}>
      <Drawer.Content placement="bottom">
        <Drawer.Dialog>
          <Drawer.Handle />
          <Drawer.CloseTrigger />
          <Drawer.Header>
            <Drawer.Heading className="text-xl font-semibold">{heading}</Drawer.Heading>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-6 text-foreground">{children}</Drawer.Body>
          <Drawer.Footer>{footer}</Drawer.Footer>
        </Drawer.Dialog>
      </Drawer.Content>
    </Drawer.Backdrop>
  );
}
