// Government sites that leave their intermediate certificate out of the chain they send (strict clients then refuse
// them: "UnknownIssuer"). For each, the missing intermediate is kept here, pinned by the SHA-256 of its DER bytes, and
// given to an HTTP client for that exact host only; verification is never turned off. A host is added only after its
// served chain was checked and found to lack the intermediate its certificate names ("CA Issuers").
//   taxinformation.cbic.gov.in: Sectigo Public Server Authentication CA OV R36 (cbic.ts)
//   mptax.mp.gov.in: sends GeoTrust EV RSA CA 2018, but its certificate is issued by GeoTrust G5 TLS RSA4096 SHA384 2022
//     CA1 (checked 24-Dec-2026: openssl verify fails with what it sends, passes with this intermediate)
// gst.karnataka.gov.in also fails from Mumbai ("UnknownIssuer") but its chain could not be read from here: not added.
import { CBIC_HOST, CBIC_INTERMEDIATE_PEM, CBIC_INTERMEDIATE_SHA256 } from "./cbic.ts";
// from http://cacerts.digicert.com/GeoTrustG5TLSRSA4096SHA3842022CA1.crt (the site certificate's "CA Issuers"
// address), checked 24-Dec-2026; issued by DigiCert TLS RSA4096 Root G5; valid until 25-May-2032
export const MPTAX_INTERMEDIATE_PEM = `-----BEGIN CERTIFICATE-----
MIIGuzCCBKOgAwIBAgIQDqcatLmzD2f1puYxdp3OnDANBgkqhkiG9w0BAQwFADBN
MQswCQYDVQQGEwJVUzEXMBUGA1UEChMORGlnaUNlcnQsIEluYy4xJTAjBgNVBAMT
HERpZ2lDZXJ0IFRMUyBSU0E0MDk2IFJvb3QgRzUwHhcNMjIwNTI2MDAwMDAwWhcN
MzIwNTI1MjM1OTU5WjBYMQswCQYDVQQGEwJVUzEXMBUGA1UEChMORGlnaUNlcnQs
IEluYy4xMDAuBgNVBAMTJ0dlb1RydXN0IEc1IFRMUyBSU0E0MDk2IFNIQTM4NCAy
MDIyIENBMTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAL4V72JF7Pv3
nHcNcBJCuQbhZ4XfdWMJLRcbDKCOvqXu1zkIQYYSX5P/Q7I+G45fKK1AIfQNC2gp
2B2vHuncmqUUQtrDBXOpMq3D0MovcAaj7J0+TVAMTGv6aoG70u1hniQZEPOOT3sY
xwPxvQw1yoDLAv+90XTuQ4793V7Bq3j5FcLZSSx1M8CEDXj22hixzjiaxf6XNeM7
uEL/avWriOMv+HGE5gaKIe/QVGNqcJlnJLyyi2zHMPV+M5fF4/vwk9TOLY1FGNTg
l58tlqicKfsvoaftdoErQkRirjtG7wsLpmlUaw5vFxe3f0hByr6EFe6adp1yQU0D
moA06VJpceY6Jw2afvPOhAf/fSWQr1q9FRtTH25hh/wrAWiwR5cbJJMIkZv07oSH
s5qs3DxswsdwKe7BGRwA7kgxczZ13NX+r7iQOsIIhPuicapQg4OU5vNGSI6G9Ot5
uung6KMV3hDUjZvafqKfAyyAiTRF/tuGG+uqnGJySTmEPrr5RiP72NEg6htJdg4P
ID8wHZNm7OXhvFMEZvYs+veEqaj2ZiK3bgnhdkcvNbi69JhdvV19Et5LRvU5mhRH
Xj0z4E020S4GG9B7lsP39DlcLmH9O5KSk/DFcTyFeKJnZFWcvn/WV3+Hqd4XGMAF
xJIp36TGHS6tqcFoL2haw829jFbGXpw9AgMBAAGjggGKMIIBhjASBgNVHRMBAf8E
CDAGAQH/AgEAMB0GA1UdDgQWBBSYlEYfmEHMb9QUZN2KF32dOuwVSzAfBgNVHSME
GDAWgBRRMxztNkCvF9MlzWlo8q9OIz6zQTAOBgNVHQ8BAf8EBAMCAYYwHQYDVR0l
BBYwFAYIKwYBBQUHAwEGCCsGAQUFBwMCMHoGCCsGAQUFBwEBBG4wbDAkBggrBgEF
BQcwAYYYaHR0cDovL29jc3AuZGlnaWNlcnQuY29tMEQGCCsGAQUFBzAChjhodHRw
Oi8vY2FjZXJ0cy5kaWdpY2VydC5jb20vRGlnaUNlcnRUTFNSU0E0MDk2Um9vdEc1
LmNydDBGBgNVHR8EPzA9MDugOaA3hjVodHRwOi8vY3JsMy5kaWdpY2VydC5jb20v
RGlnaUNlcnRUTFNSU0E0MDk2Um9vdEc1LmNybDA9BgNVHSAENjA0MAsGCWCGSAGG
/WwCATAHBgVngQwBATAIBgZngQwBAgEwCAYGZ4EMAQICMAgGBmeBDAECAzANBgkq
hkiG9w0BAQwFAAOCAgEAP/rmk/NMCKHibrQF3m7KbdzCnaRwxJwqi8l1A+iJqjYC
5hb1X1R8xKEJtBZ7tBjoHsI5/TChrj/f8Ohe3RdilEz2jGjPX34AinRkUj1zXtFh
YmPOdI9nrmbjDJwjHPsnP1dcK3R+uqvRlCUy4eZAhSLxjt8EY8tdE+J37qqCOZWK
MPkVZMpB3cjCmj8Hnp3n7x7wCEDEKf2MBeFfbxYv5uiK+HpwMqNMttqGS8uTyhKn
Qyqj25+oovQssNc4Q8hkhpInaVjOEJktrKoVqrdXlrh0laEf1bks/WQWtKeyqWzN
vAtut82uXZ+ZL9e7+Fqgvis5Du394HoUdzS+BCiNeQnnAl5vDv7RL34EEnD4ExLW
JPGjBgU9TxZl+98UEbV+IEHvfc02awUeAr4/fMbdrBXTqkfIP37mHFeU82HvY/7h
33LhxYYACPLWAcCwYYyMd+bY4VTNoT+R9m6PlilbUbyRYVK5vWQz3lX3BvmnDp05
4KVJZEEolW0lILfaf8kYyeZaiQJqWxIJwCa2j1Whu1Lf3wFpu0JpgoNqOpO6QTj1
mSX+s8a6YgodE4XsXakXcpwcUnQtdGEDxMtkjYsmSCXggjF9zPFi9s4ySBhmjjw5
K2uxLnI+Cf0vWDn/wAOxm/sV4Aq8tMfRuAlF23HIHJVLVJ4OLeYKphjOq8+W/ZM=
-----END CERTIFICATE-----`;
export const MPTAX_INTERMEDIATE_SHA256 = "0030c68c53fc05237fcc7ab6017d81febba06315526c57f7e72907c87b982b61";
export const PINNED: Record<string, { name: string, pem: string, sha256: string }> = {
  [CBIC_HOST]: { name: "CBIC", pem: CBIC_INTERMEDIATE_PEM, sha256: CBIC_INTERMEDIATE_SHA256 },
  "mptax.mp.gov.in": { name: "MP Commercial Tax", pem: MPTAX_INTERMEDIATE_PEM, sha256: MPTAX_INTERMEDIATE_SHA256 },
};
// the pinned intermediate for a URL's exact host (no www. or other subdomain), or null
export function pinOf(url: string) { try { return PINNED[new URL(url).hostname.toLowerCase()] || null; } catch { return null; } }
