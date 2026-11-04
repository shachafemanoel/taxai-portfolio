# VEGA Mobile API Contract

The canonical mobile API contract lives at:

`../contracts/api-contract.md`

VEGA must keep Swift DTO property names camelCase and map every mobile-consumed
JSON field with explicit `CodingKeys` for the snake_case wire contract.

Do not add endpoint-specific contract details here. Update the root contract and
the matching Swift DTOs together.
