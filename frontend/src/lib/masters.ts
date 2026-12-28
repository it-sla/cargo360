import type {
  AccountExecutiveIn,
  AccountExecutiveOut,
  AirlineIn,
  AirlineOut,
  AirportIn,
  AirportOut,
  CustomerIn,
  CustomerOut,
  PartyIn,
  PartyOut,
  ProductIn,
  ProductOut,
} from '../api/types'

export type MasterResource =
  | 'airlines'
  | 'airports'
  | 'products'
  | 'customers'
  | 'parties'
  | 'account-executives'

export interface MasterField {
  key: string
  label: string
  required?: boolean
}

export interface MasterConfig {
  resource: MasterResource
  label: string
  singular: string
  /** The field shown in a MasterCombobox and as the main table column. */
  nameKey: string
  fields: MasterField[]
}

export const MASTERS: MasterConfig[] = [
  {
    resource: 'airlines',
    label: 'Airlines',
    singular: 'airline',
    nameKey: 'name',
    fields: [
      { key: 'iata_code', label: 'IATA code', required: true },
      { key: 'name', label: 'Name', required: true },
      { key: 'awb_prefix', label: 'AWB prefix', required: true },
    ],
  },
  {
    resource: 'airports',
    label: 'Airports',
    singular: 'airport',
    nameKey: 'code',
    fields: [
      { key: 'code', label: 'Code', required: true },
      { key: 'city', label: 'City' },
      { key: 'country_code', label: 'Country code' },
    ],
  },
  {
    resource: 'products',
    label: 'Products',
    singular: 'product',
    nameKey: 'name',
    fields: [{ key: 'name', label: 'Name', required: true }],
  },
  {
    resource: 'customers',
    label: 'Customers',
    singular: 'customer',
    nameKey: 'name',
    fields: [{ key: 'name', label: 'Name', required: true }],
  },
  {
    resource: 'parties',
    label: 'Parties',
    singular: 'party',
    nameKey: 'name',
    fields: [
      { key: 'name', label: 'Name', required: true },
      { key: 'address', label: 'Address' },
      { key: 'postal_code', label: 'Postal code' },
    ],
  },
  {
    resource: 'account-executives',
    label: 'Account executives',
    singular: 'account executive',
    nameKey: 'initials',
    // user_id is left out: 05-frontend.md has no spec for linking an AE to a login user (Q15).
    fields: [
      { key: 'initials', label: 'Initials', required: true },
      { key: 'full_name', label: 'Full name' },
    ],
  },
]

export function masterConfig(resource: string): MasterConfig | undefined {
  return MASTERS.find((m) => m.resource === resource)
}

export type MasterOutUnion =
  | AirlineOut
  | AirportOut
  | ProductOut
  | CustomerOut
  | PartyOut
  | AccountExecutiveOut

export type MasterInUnion = AirlineIn | AirportIn | ProductIn | CustomerIn | PartyIn | AccountExecutiveIn
