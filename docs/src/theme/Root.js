import { Redirect, useLocation } from "@docusaurus/router";

export default function Root({ children }) {
    const { pathname, search, hash } = useLocation();

    // Keep stale in-app home links in the chain docs without emitting an
    // index.html that would shadow Vercel's Gateway home rewrite.
    if (pathname === "/") {
        return <Redirect to={`/chain${search}${hash}`} />;
    }

    return children;
}
