"use client";

import { Table } from "@heroui/react";
import { landingLabels } from "@/data/landing-labels";
import { Section } from "./landing-frame";
import { Reveal } from "./reveal";

const { compare } = landingLabels;

/** Holyfake against Polymarket: four plain rows, our column tinted. */
export function Compare() {
  return (
    <Section id="compare" sub={compare.sub} title={compare.title}>
      <Reveal className="mx-auto max-w-4xl">
        <Table>
          <Table.ScrollContainer>
            <Table.Content aria-label={compare.tableLabel}>
              <Table.Header>
                <Table.Column isRowHeader>
                  <span className="sr-only">{compare.colTopicLabel}</span>
                </Table.Column>
                <Table.Column className="bg-accent/15 text-base font-semibold">
                  {compare.holyfake}
                </Table.Column>
                <Table.Column className="text-base">{compare.polymarket}</Table.Column>
              </Table.Header>
              <Table.Body>
                {compare.rows.map((row) => (
                  <Table.Row key={row.id} id={row.id}>
                    <Table.Cell className="font-medium whitespace-normal">{row.topic}</Table.Cell>
                    <Table.Cell className="bg-accent/10 font-medium whitespace-normal">
                      {row.holyfake}
                    </Table.Cell>
                    <Table.Cell className="whitespace-normal">{row.polymarket}</Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
        </Table>
      </Reveal>
    </Section>
  );
}
