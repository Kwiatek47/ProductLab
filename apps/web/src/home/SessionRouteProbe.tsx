import { useParams } from 'react-router';

/** Test stand-in for the session screen: shows the session id from the URL. */
export function SessionRouteProbe() {
  const { id } = useParams();
  return <p>Sesja {id}</p>;
}
