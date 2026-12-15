import type {
  AdminOwner,
  OwnerFreeze,
  OwnerLimits,
  SetOwnerLimitsRequest,
} from '@avalon-initiative/pyn-common-ui'
import type { Schemas } from './schema'
import { api, call } from './http'

const owner_ = (owner: string) => ({ params: { path: { owner } } })

export const fetchLimitDefaults = async () =>
  (await call<Schemas['LimitsListing']>(api.GET('/v1/admin/limits'))).defaults

export const fetchOwnerLimits = (owner: string) =>
  call<OwnerLimits>(api.GET('/v1/owners/{owner}/limits', owner_(owner)))

export const fetchOwnerFreeze = (owner: string) =>
  call<OwnerFreeze>(api.GET('/v1/owners/{owner}/freeze', owner_(owner)))

export const lookUpOwner = async (owner: string): Promise<AdminOwner> => {
  const [limits, freeze] = await Promise.all([fetchOwnerLimits(owner), fetchOwnerFreeze(owner)])
  return { owner, limits, freeze }
}

export const setOwnerLimits = (owner: string, body: SetOwnerLimitsRequest) =>
  call<OwnerLimits>(api.PATCH('/v1/admin/owners/{owner}/limits', { ...owner_(owner), body }))

export const freezeOwner = (owner: string, reason: string) =>
  call<OwnerFreeze>(
    api.PUT('/v1/admin/owners/{owner}/freeze', { ...owner_(owner), body: { reason } }),
  )

export const unfreezeOwner = (owner: string) =>
  call<OwnerFreeze>(api.DELETE('/v1/admin/owners/{owner}/freeze', owner_(owner)))
