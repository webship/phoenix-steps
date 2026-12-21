# The accounts of the test app, written by the build of the step pack (never by a feature):
#
#   WEBSHIP_ACCOUNTS='[{"email":"administrator@example.com"},{"email":"editor@example.com"}]' \
#   ACCOUNT_PASSWORD='dD.123123ddd' mix run priv/repo/webship_accounts.exs
#
# Each account gets the password and is confirmed; an account that is there already gets its
# password back. WEBSHIP_ACCOUNTS_MODE=remove removes the accounts of the list (their tokens go with
# them), and WEBSHIP_ACCOUNTS_MODE=list prints every account the app holds, one line each, and the
# number of records of the generated list (products).
#
# It uses only what the authentication generator (mix phx.gen.auth Accounts User users) writes:
# Site.Accounts.register_user/1, Site.Accounts.get_user_by_email/1 and
# Site.Accounts.User.password_changeset/3.
import Ecto.Query

# Only what the script prints: the development server's settings log every query.
Logger.configure(level: :warning)

alias Site.Repo
alias Site.Accounts
alias Site.Accounts.User

accounts = JSON.decode!(System.get_env("WEBSHIP_ACCOUNTS") || "[]")
password = System.get_env("ACCOUNT_PASSWORD") || "dD.123123ddd"

case System.get_env("WEBSHIP_ACCOUNTS_MODE", "write") do
  "list" ->
    from(u in User, order_by: u.email, select: {u.email, u.confirmed_at})
    |> Repo.all()
    |> Enum.each(fn {email, confirmed_at} ->
      IO.puts("#{email} #{if confirmed_at, do: "confirmed", else: "unconfirmed"}")
    end)

    # The records of the generated list, which the features make and delete again.
    IO.puts("products #{Repo.aggregate("products", :count)}")

  "remove" ->
    for %{"email" => email} <- accounts do
      case Accounts.get_user_by_email(email) do
        nil -> IO.puts("Account #{email}: not there.")
        user -> Repo.delete!(user) && IO.puts("Account #{email} removed.")
      end
    end

  _ ->
    for %{"email" => email} <- accounts do
      user =
        case Accounts.get_user_by_email(email) do
          nil ->
            {:ok, user} = Accounts.register_user(%{email: email})
            user

          user ->
            user
        end

      user
      |> User.password_changeset(%{password: password})
      |> Ecto.Changeset.put_change(:confirmed_at, user.confirmed_at || DateTime.utc_now(:second))
      |> Repo.update!()

      IO.puts("Account #{email} written.")
    end
end
