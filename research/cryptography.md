# Post-quantum readiness

**Status:** guidance reviewed. No feature exists.

## Question

What should a map say about the cryptography in a project, and what must it not claim?

## Findings

| Finding | Source, date read 2026-12-26 |
|---|---|
| ML-KEM (FIPS 203), ML-DSA (FIPS 204) and SLH-DSA (FIPS 205) have been final since August 2024. FN-DSA and HQC are still being standardised | [NIST project page](https://csrc.nist.gov/projects/post-quantum-cryptography) |
| NIST will deprecate and finally remove quantum-vulnerable algorithms from its standards by 2035 | same |
| The transition report, IR 8547, became final on 2026-10-27 | [NIST IR 8547](https://csrc.nist.gov/pubs/ir/8547/final) |
| OpenSSL 3.5, released on 2025-04-08, supports all three standards | [OpenSSL](https://openssl-library.org/post/2025-04-08-openssl-35-final-release/) |
| CycloneDX can list algorithms, keys and certificates in a cryptography bill of materials | [CycloneDX](https://cyclonedx.org/capabilities/cbom/) |

We found no evidence that present quantum computers can break production cryptography, and we do not claim it. The present concern is data recorded now and read later. It matters for data that must stay secret for many years.

## Proposed use

1. Import a CycloneDX file made by an existing tool. Do not write another scanner.
2. Show each use of cryptography on the part that contains it, with algorithm, purpose and how long the data must stay secret.
3. List what blocks a change, such as a partner's protocol.
4. Never change cryptography automatically, and never write our own.

**Alternatives:** CBOMkit (Apache-2.0) as the source of the list. **Risks:** a scanner misses cryptography inside dependencies and devices, so an empty list must say "none found", not "none". **Licensing:** liboqs needs a manual licence check.

**Limitations:** the body of IR 8547 was not read, so no dates per algorithm are given.

**Validated when:** a project with known uses is listed correctly, including one that must be reported as unknown.
