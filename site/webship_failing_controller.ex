defmodule SiteWeb.WebshipFailingController do
  # One route of the step pack's own (GET /failing): a page that fails, for the steps of a server
  # error. In production the app answers it with its 500 page; the development server with its
  # debug page, which names the error below.
  use SiteWeb, :controller

  def show(_conn, _params) do
    raise "The test app failed on purpose"
  end
end
